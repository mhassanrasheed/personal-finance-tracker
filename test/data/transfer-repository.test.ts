import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import type { Database } from "../../src/data/db/client";
import { accounts, categories, connections, remittances, transactionLinks, transactions } from "../../src/data/db/schema";
import { DrizzleReferenceDataRepository } from "../../src/data/repositories/drizzle-reference-data-repository";
import { DrizzleTransactionQueryRepository } from "../../src/data/repositories/drizzle-transaction-query-repository";
import { DrizzleTransferRepository } from "../../src/data/transfers";
import { seedReferenceData } from "../../src/domain/reference-data";
import { linkTransfers, unpairRemittanceFunding } from "../../src/domain/transfers";
import { createTestDb } from "../helpers/db";

describe("DrizzleTransferRepository (PGlite)", () => {
  let db: Database;
  let barclays: string;
  let monzo: string;

  beforeEach(async () => {
    ({ db } = await createTestDb());
    await seedReferenceData(new DrizzleReferenceDataRepository(db));
    const [c1] = await db.insert(connections).values({ institutionId: "barclays", integration: "file_import" }).returning();
    const [c2] = await db.insert(connections).values({ institutionId: "monzo", integration: "monzo_api" }).returning();
    barclays = (await db.insert(accounts).values({ connectionId: c1!.id, externalId: "b", type: "current", displayName: "Barclays" }).returning())[0]!.id;
    monzo = (await db.insert(accounts).values({ connectionId: c2!.id, externalId: "m", type: "current", displayName: "Monzo" }).returning())[0]!.id;
  });

  async function tx(accountId: string, externalId: string, amountMinor: number, extra: Partial<typeof transactions.$inferInsert> = {}) {
    const [t] = await db
      .insert(transactions)
      .values({
        accountId,
        externalId,
        status: "booked",
        occurredAt: new Date("2030-01-01T12:00:00Z"),
        localDate: "2030-01-01",
        amountMinor,
        currency: "GBP",
        descriptionRaw: "Example",
        description: "Example",
        fingerprint: externalId,
        kindSource: "rule",
        ...extra,
      })
      .returning();
    return t!.id;
  }

  it("links the two sides once, sets both kinds, and shows the other account in the list", async () => {
    const out = await tx(barclays, "o", -10000, { kind: "bank_transfer_out" });
    const inn = await tx(monzo, "i", 10000, { kind: "internal_transfer" });
    const repo = new DrizzleTransferRepository(db);

    expect(await linkTransfers(repo)).toEqual({ linked: 1 });
    expect(await linkTransfers(repo)).toEqual({ linked: 0 });

    const links = await db.select().from(transactionLinks);
    expect(links).toMatchObject([{ fromTransactionId: out, toTransactionId: inn, linkType: "internal_transfer", source: "rule" }]);
    const kinds = await db.select({ id: transactions.id, kind: transactions.kind }).from(transactions);
    expect(kinds.every((k) => k.kind === "internal_transfer")).toBe(true);

    const page = await new DrizzleTransactionQueryRepository(db).list({ page: 1 }, 10, 0);
    const byId = new Map(page.items.map((i) => [i.id, i]));
    expect(byId.get(out)!.linkedAccountName).toBe("Monzo");
    expect(byId.get(inn)!.linkedAccountName).toBe("Barclays");
  });

  it("never pairs a payment that paid for a remittance, and undoes an automatic pair made before the remittance", async () => {
    const lemfi = await tx(barclays, "lemfi", -5000, { kind: "bank_transfer_out", localDate: "2030-01-03" });
    const arrived = await tx(monzo, "in", 5000, { kind: "internal_transfer", localDate: "2030-01-01" });
    const [transfers] = await db.select().from(categories).where(eq(categories.slug, "transfers"));
    await db.update(transactions).set({ categoryId: transfers!.id, categorySource: "rule" }).where(eq(transactions.id, arrived));
    // Paired automatically before the LemFi statement said where the money went.
    expect(await linkTransfers(new DrizzleTransferRepository(db))).toEqual({ linked: 1 });
    await db.insert(remittances).values({ fundingTransactionId: lemfi, sentAt: new Date("2030-01-01T12:00:00Z"), sendAmountMinor: 5000, source: "lemfi_statement" });

    expect(await unpairRemittanceFunding(new DrizzleTransferRepository(db))).toEqual({ unpaired: 1 });
    expect(await db.select().from(transactionLinks)).toHaveLength(0);
    const [freed] = await db.select().from(transactions).where(eq(transactions.id, arrived));
    expect(freed).toMatchObject({ kindSource: "default", categoryId: null, categorySource: "default" });
    // And it isn't paired again.
    expect(await linkTransfers(new DrizzleTransferRepository(db))).toEqual({ linked: 0 });
    expect(await unpairRemittanceFunding(new DrizzleTransferRepository(db))).toEqual({ unpaired: 0 });
  });

  it("keeps a pair you made by hand, even on a remittance payment", async () => {
    const lemfi = await tx(barclays, "lemfi", -5000, { kind: "bank_transfer_out" });
    const arrived = await tx(monzo, "in", 5000, { kind: "internal_transfer" });
    await db.insert(transactionLinks).values({ fromTransactionId: lemfi, toTransactionId: arrived, linkType: "internal_transfer", confidence: "1.00", source: "user" });
    await db.insert(remittances).values({ fundingTransactionId: lemfi, sentAt: new Date("2030-01-01T12:00:00Z"), sendAmountMinor: 5000, source: "manual" });
    expect(await unpairRemittanceFunding(new DrizzleTransferRepository(db))).toEqual({ unpaired: 0 });
    expect(await db.select().from(transactionLinks)).toHaveLength(1);
  });

  it("leaves rows set by hand, reversed or replaced alone", async () => {
    await tx(barclays, "o1", -500, { kind: "bank_transfer_out", kindSource: "user" });
    await tx(barclays, "o2", -600, { kind: "bank_transfer_out", status: "reversed" });
    await tx(monzo, "i1", 500, { kind: "internal_transfer" });
    await tx(monzo, "i2", 600, { kind: "internal_transfer" });
    expect(await linkTransfers(new DrizzleTransferRepository(db))).toEqual({ linked: 0 });
  });
});
