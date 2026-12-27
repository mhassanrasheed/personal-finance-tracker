import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import type { Database } from "../../src/data/db/client";
import { accounts, categories, categoryRules, connections, loanPeople, merchants, remittances, transactionLinks, transactions } from "../../src/data/db/schema";
import { DrizzleReferenceDataRepository } from "../../src/data/repositories/drizzle-reference-data-repository";
import { DrizzleTransactionQueryRepository } from "../../src/data/repositories/drizzle-transaction-query-repository";
import { DrizzleCategorisationRepository } from "../../src/data/categorisation";
import { DrizzleClassificationRepository } from "../../src/data/classification";
import { DrizzleManualTransferRepository, DrizzleTransferRepository } from "../../src/data/transfers";
import { categoriseTransactions } from "../../src/domain/categorisation";
import { classifyTransactions } from "../../src/domain/classification";
import { seedReferenceData } from "../../src/domain/reference-data";
import { linkByHand, linkTransfers, loadSuggestedTransfers, rejectPair, undoAutoPair, unpairRemittanceFunding } from "../../src/domain/transfers";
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

  const row = async (id: string) => (await db.select().from(transactions).where(eq(transactions.id, id)))[0]!;
  const process = async () => {
    await classifyTransactions(new DrizzleClassificationRepository(db));
    const r = await linkTransfers(new DrizzleTransferRepository(db));
    await categoriseTransactions(new DrizzleCategorisationRepository(db));
    return r.linked;
  };

  it("leaves a payment to a friend and an equal credit from someone else alone, and suggests them until you say no", async () => {
    const out = await tx(monzo, "o", -5000, { kind: "bank_transfer_out", counterparty: "Sam Other", description: "Sam Other" });
    const inn = await tx(barclays, "i", 5000, { kind: "income", localDate: "2030-01-03", description: "COUNTER CREDIT" });
    expect(await process()).toBe(0);
    expect((await row(out)).kind).toBe("bank_transfer_out");
    expect((await row(inn)).kind).toBe("income");

    const manual = new DrizzleManualTransferRepository(db);
    const [s] = await loadSuggestedTransfers(new DrizzleTransferRepository(db), manual);
    expect(s).toMatchObject({ out: { id: out, accountName: "Monzo" }, inn: { id: inn, accountName: "Barclays" } });
    await rejectPair(manual, out, inn);
    await rejectPair(manual, inn, out);
    expect(await loadSuggestedTransfers(new DrizzleTransferRepository(db), manual)).toEqual([]);

    // Changing your mind: linking them by hand forgets the no.
    expect(await manual.rejectedLinks(10)).toMatchObject([{ outId: out, inId: inn, fromAccount: "Monzo", toAccount: "Barclays" }]);
    await linkByHand(manual, out, inn);
    expect(await manual.rejectedLinks(10)).toEqual([]);
  });

  it("undoes an automatic pair for good and files both sides again", async () => {
    const out = await tx(barclays, "o", -10000, { kind: "bank_transfer_out", description: "RENT" });
    const inn = await tx(monzo, "i", 10000, { kind: "internal_transfer", description: "Monzo top up" });
    expect(await process()).toBe(1);
    expect(await row(out)).toMatchObject({ kind: "internal_transfer", categorySource: "rule" });

    const manual = new DrizzleManualTransferRepository(db);
    const [auto] = await manual.autoLinks(10);
    expect(auto).toMatchObject({ fromAccount: "Barclays", toAccount: "Monzo", amountMinor: -10000 });
    await undoAutoPair(new DrizzleTransferRepository(db), auto!.linkId);
    for (let i = 0; i < 2; i++) expect(await process()).toBe(0);
    expect(await db.select().from(transactionLinks)).toHaveLength(0);
    expect(await row(out)).toMatchObject({ kind: "other", needsReview: true });
    expect(await row(inn)).toMatchObject({ kind: "internal_transfer", kindSource: "rule" });
    await expect(undoAutoPair(new DrizzleTransferRepository(db), auto!.linkId)).rejects.toThrow(/no longer/);
  });

  it("won't undo a link you made, and keeps kinds and categories set by hand when undoing", async () => {
    const [housing] = await db.select().from(categories).where(eq(categories.slug, "housing"));
    const out = await tx(barclays, "o", -10000, { kind: "internal_transfer", kindSource: "user", categoryId: housing!.id, categorySource: "user" });
    const inn = await tx(monzo, "i", 10000, { kind: "internal_transfer" });
    const [link] = await db.insert(transactionLinks).values({ fromTransactionId: out, toTransactionId: inn, linkType: "internal_transfer", confidence: "0.95", source: "user" }).returning();
    const repo = new DrizzleTransferRepository(db);
    await expect(undoAutoPair(repo, link!.id)).rejects.toThrow(/no longer/);
    await db.update(transactionLinks).set({ source: "rule" });
    await undoAutoPair(repo, link!.id);
    expect(await row(out)).toMatchObject({ kind: "internal_transfer", kindSource: "user", categoryId: housing!.id, categorySource: "user" });
  });

  it("knows people from Loans, and shops you filed", async () => {
    await db.insert(loanPeople).values({ name: "Alex Example" });
    const out = await tx(barclays, "o", -10000, { kind: "bank_transfer_out", description: "ALEX EXAMPLE" });
    const inn = await tx(monzo, "i", 10000, { kind: "internal_transfer" });
    expect(await process()).toBe(0);

    await db.delete(loanPeople);
    const [housing] = await db.select().from(categories).where(eq(categories.slug, "housing"));
    const [m] = await db.insert(merchants).values({ normalisedKey: "alex example", displayName: "ALEX EXAMPLE" }).onConflictDoUpdate({ target: merchants.normalisedKey, set: { displayName: "x" } }).returning();
    const [rule] = await db.insert(categoryRules).values({ matchType: "merchant", pattern: m!.id, merchantId: m!.id, categoryId: housing!.id, priority: 10, source: "user" }).returning();
    expect(await linkTransfers(new DrizzleTransferRepository(db))).toEqual({ linked: 0 });
    await db.update(transactions).set({ categoryRuleId: null });
    await db.delete(categoryRules).where(eq(categoryRules.id, rule!.id));
    expect(await linkTransfers(new DrizzleTransferRepository(db))).toEqual({ linked: 1 });
    expect([(await row(out)).kind, (await row(inn)).kind]).toEqual(["internal_transfer", "internal_transfer"]);
  });
});
