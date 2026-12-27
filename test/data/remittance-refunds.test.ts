import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { DrizzleCategorisationRepository } from "../../src/data/categorisation";
import { DrizzleClassificationRepository } from "../../src/data/classification";
import type { Database } from "../../src/data/db/client";
import { accounts, categories, connections, remittances, transactionLinks, transactions } from "../../src/data/db/schema";
import { DrizzleDashboardRepository } from "../../src/data/dashboard";
import { DrizzleLoanRepository } from "../../src/data/loans";
import { DrizzleRemittanceRepository } from "../../src/data/remittances";
import { DrizzleReferenceDataRepository } from "../../src/data/repositories/drizzle-reference-data-repository";
import { DrizzleTransferRepository } from "../../src/data/transfers";
import { categoriseTransactions } from "../../src/domain/categorisation";
import { classifyTransactions } from "../../src/domain/classification";
import type { RemittancePurpose } from "../../src/domain/model/values";
import { seedReferenceData } from "../../src/domain/reference-data";
import { withTransferPurposes } from "../../src/domain/remittances";
import { sentHomeOf } from "../../src/domain/savings";
import { linkTransfers } from "../../src/domain/transfers";
import { createTestDb } from "../helpers/db";

describe("money back from LemFi (PGlite)", () => {
  let db: Database;
  let repo: DrizzleRemittanceRepository;
  let current: string;
  let other: string;

  beforeEach(async () => {
    ({ db } = await createTestDb());
    await seedReferenceData(new DrizzleReferenceDataRepository(db));
    repo = new DrizzleRemittanceRepository(db);
    const [c] = await db.insert(connections).values({ institutionId: "monzo", integration: "monzo_api" }).returning();
    const account = async (externalId: string) => (await db.insert(accounts).values({ connectionId: c!.id, externalId, type: "current", displayName: externalId }).returning())[0]!.id;
    current = await account("Current");
    other = await account("Other");
  });

  let n = 0;
  async function bank(localDate: string, amountMinor: number, description = "LemFi", accountId = current) {
    n += 1;
    const [t] = await db
      .insert(transactions)
      .values({ accountId, externalId: `t${n}`, status: "booked", occurredAt: new Date(`${localDate}T12:00:00Z`), localDate, amountMinor, currency: "GBP", description, descriptionRaw: description, fingerprint: `f${n}` })
      .returning();
    return t!.id;
  }
  const send = (sentOn: string, paid: number, purpose: RemittancePurpose = "home", fundingTransactionId: string | null = null) =>
    repo.create({ sentOn, sendAmountMinor: paid, feeMinor: 0, receiveAmountMinor: null, receiveCurrency: "PKR", recipientName: "Example Person", purpose, reference: null, notes: null, fundingTransactionId });
  async function process() {
    await classifyTransactions(new DrizzleClassificationRepository(db));
    await linkTransfers(new DrizzleTransferRepository(db));
    await categoriseTransactions(new DrizzleCategorisationRepository(db));
  }
  const filed = async (id: string) =>
    (await db.select({ kind: transactions.kind, slug: categories.slug, review: transactions.needsReview }).from(transactions).leftJoin(categories, eq(categories.id, transactions.categoryId)).where(eq(transactions.id, id)))[0];
  const status = async (id: string) => (await db.select().from(remittances).where(eq(remittances.id, id)))[0]!.status;

  it("ties a returned loan to its transfer: filed as a loan abroad and no longer lent", async () => {
    const id = await send("2030-03-01", 20000, "loan", await bank("2030-03-01", -20000));
    await repo.setPurpose(id, "loan", false); // files the bank payment too
    await process();
    const loans = new DrizzleLoanRepository(db);
    expect(await loans.entries()).toHaveLength(1);
    const back = await bank("2030-03-04", 20000);
    await process();
    await process(); // and again: nothing changes
    expect(await filed(back)).toEqual({ kind: "remittance", slug: "international-transfers.loans", review: false });
    expect(await status(id)).toBe("refunded");
    expect(await loans.entries()).toEqual([]);
    expect(await repo.refunds()).toEqual([{ transactionId: back, localDate: "2030-03-04", amountMinor: 20000, purpose: "loan" }]);
    expect((await repo.list())[0]).toMatchObject({ id, refunded: true });
    expect(await repo.waitingPayments()).toEqual([]);
  });

  it("cancels out in the figure the payment was counted in, wherever that was filed", async () => {
    // Added by hand: the bank payment keeps its general category, whatever purpose you gave the transfer.
    const paid = await bank("2030-03-01", -20000);
    await process();
    await send("2030-03-01", 20000, "loan", paid);
    const back = await bank("2030-03-04", 20000);
    await process();
    expect((await filed(back))!.slug).toBe((await filed(paid))!.slug);
    const rows = await new DrizzleDashboardRepository(db).rowsBetween("2030-03-01", "2030-03-31");
    expect(rows.reduce((s, r) => s + sentHomeOf(r), 0)).toBe(0);
    // Remittances goes by the transfer's own purpose, so there it comes off loans.
    const sends = await repo.list();
    expect(withTransferPurposes(sends, await repo.refunds(), await repo.waitingPayments()).map((r) => r.purpose)).toEqual(["loan"]);
  });

  it("follows the transfer's purpose, and lets go when the money back turns out not to be", async () => {
    const id = await send("2030-03-01", 20000);
    const back = await bank("2030-03-04", 20000);
    await process();
    await repo.setPurpose(id, "gift", false);
    await process();
    expect((await filed(back))!.slug).toBe("international-transfers.gifts");
    await db.update(transactions).set({ status: "reversed" }).where(eq(transactions.id, back));
    await process();
    expect(await status(id)).toBe("completed");
    expect(await repo.refunds()).toEqual([]);
  });

  it("leaves a category you chose alone, and an amount that fits two transfers untied", async () => {
    const [charity] = await db.select().from(categories).where(eq(categories.slug, "international-transfers.charity"));
    const ids = [await send("2030-03-01", 20000), await send("2030-03-02", 20000), await send("2030-03-02", 7000)];
    const untied = await bank("2030-03-04", 20000);
    const chosen = await bank("2030-03-05", 7000);
    await db.update(transactions).set({ categoryId: charity!.id, categorySource: "user" }).where(eq(transactions.id, chosen));
    await process();
    expect(await Promise.all(ids.map(status))).toEqual(["completed", "completed", "refunded"]);
    expect((await filed(untied))!.slug).toBe("international-transfers");
    expect((await filed(chosen))!.slug).toBe("international-transfers.charity");
    expect((await repo.refunds()).map((r) => [r.amountMinor, r.purpose])).toEqual([[7000, "charity"], [20000, "other"]]);
  });

  it("never pairs money back with a payment from another account", async () => {
    await bank("2030-03-04", -20000, "MONZO TOP UP", other);
    const back = await bank("2030-03-04", 20000);
    await process();
    expect((await filed(back))!.kind).toBe("remittance");
    expect(await db.select().from(transactionLinks)).toEqual([]);
  });

  it("counts money the bank called income once you file it under money sent abroad", async () => {
    const [home] = await db.select().from(categories).where(eq(categories.slug, "international-transfers.home"));
    const back = await bank("2030-03-04", 20000, "EXAMPLE PAYMENTS LTD");
    await db.update(transactions).set({ kind: "income", kindSource: "rule", categoryId: home!.id, categorySource: "user" }).where(eq(transactions.id, back));
    expect((await repo.refunds()).map((r) => [r.amountMinor, r.purpose])).toEqual([[20000, "home"]]);
  });
});
