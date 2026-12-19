import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import type { Database } from "../../src/data/db/client";
import { accounts, categories, connections, loanPeople, remittances, transactions } from "../../src/data/db/schema";
import { DrizzleLoanRepository } from "../../src/data/loans";
import { DrizzleReferenceDataRepository } from "../../src/data/repositories/drizzle-reference-data-repository";
import { addEntry, loadLedger, mergePeople, renamePerson, separateName } from "../../src/domain/loans";
import { seedReferenceData } from "../../src/domain/reference-data";
import { importSplitwise, parseSplitwiseExport } from "../../src/domain/splitwise";
import { DrizzleSplitwiseRepository } from "../../src/data/splitwise";
import { splitwiseExpense, splitwiseFile } from "../helpers/splitwise";
import { createTestDb } from "../helpers/db";

describe("DrizzleLoanRepository (PGlite)", () => {
  let db: Database;
  let repo: DrizzleLoanRepository;
  let accountId: string;
  let n = 0;

  beforeEach(async () => {
    ({ db } = await createTestDb());
    await seedReferenceData(new DrizzleReferenceDataRepository(db));
    repo = new DrizzleLoanRepository(db);
    const [c] = await db.insert(connections).values({ institutionId: "starling", integration: "starling_pat" }).returning();
    const [a] = await db.insert(accounts).values({ connectionId: c!.id, externalId: "a", type: "current", displayName: "Current" }).returning();
    accountId = a!.id;
  });

  async function payment(slug: string, localDate: string, amountMinor: number, x: Partial<typeof transactions.$inferInsert> = {}) {
    const [c] = await db.select().from(categories).where(eq(categories.slug, slug));
    const id = `t${++n}`;
    const [t] = await db
      .insert(transactions)
      .values({
        accountId,
        externalId: id,
        status: "booked",
        occurredAt: new Date(`${localDate}T12:00:00Z`),
        localDate,
        amountMinor,
        currency: "GBP",
        description: "ALEX EXAMPLE",
        descriptionRaw: "ALEX EXAMPLE",
        fingerprint: id,
        categoryId: c!.id,
        ...x,
      })
      .returning();
    return t!.id;
  }
  const transfer = (x: Partial<typeof remittances.$inferInsert> = {}) =>
    db
      .insert(remittances)
      .values({ sentAt: new Date("2030-04-01T12:00:00Z"), sendAmountMinor: 5000, feeMinor: 99, recipientName: "Sam Example", purpose: "loan", source: "manual", ...x })
      .returning();
  const summary = async () => (await loadLedger(repo)).map((p) => [p.name, p.balances[0]!.balanceMinor, p.entries.length]);

  it("reads loan payments, leaving out other categories, reversed rows and replaced ones", async () => {
    const kept = await payment("loans.lent", "2030-01-01", -10000);
    await payment("loans.lent", "2030-02-01", 4000, { counterparty: "Alex Example" });
    await payment("loans", "2030-02-02", -100, { counterparty: " " });
    await payment("loans.lent", "2030-02-03", -7000, { status: "reversed" });
    await payment("loans.lent", "2030-02-03", -7000, { supersededById: kept });
    await payment("international-transfers", "2030-02-03", -7000);
    expect(await summary()).toEqual([["Alex Example", 6100, 3]]);
  });

  it("counts a loan sent home once, without its fee, and lets it be a repayment", async () => {
    const pay = await payment("loans.lent", "2030-04-01", -5099);
    const [r] = await transfer({ fundingTransactionId: pay });
    await transfer({ purpose: "home" });
    await transfer({ status: "refunded" });
    expect(await summary()).toEqual([["Sam Example", 5000, 1]]);

    // Added without its bank payment, which is still filed under Loans.
    await payment("loans.lent", "2030-05-02", -3099, { counterparty: "LemFi", kind: "remittance" });
    await transfer({ sentAt: new Date("2030-05-01T12:00:00Z"), sendAmountMinor: 3000 });
    expect(await summary()).toEqual([["Sam Example", 8000, 2]]);
    await db.delete(remittances).where(eq(remittances.sendAmountMinor, 3000));
    await db.delete(transactions).where(eq(transactions.counterparty, "LemFi"));

    expect(await repo.setTransferType(r!.id, "repaying")).toBe(true);
    expect((await loadLedger(repo))[0]).toMatchObject({ balances: [{ repaidMinor: 5000, lentMinor: 0, balanceMinor: 5000 }] });
    expect(await repo.setTransferType(accountId, "repaying")).toBe(false);
  });

  it("merges, renames and separates people, keeping hand-added entries", async () => {
    await payment("loans.lent", "2030-01-01", -10000);
    await payment("loans.lent", "2030-02-01", 4000, { counterparty: "A Example" });
    await addEntry(repo, "A Example", { type: "paid_back", date: "2030-03-01", amountMinor: 1000, note: "cash" });
    const find = async (name: string) => (await loadLedger(repo)).find((p) => p.name === name)!;

    const id = await mergePeople(repo, (await find("A Example")).id, (await find("Alex Example")).id);
    expect(await summary()).toEqual([["Alex Example", 5000, 3]]);
    expect(await db.select().from(loanPeople)).toHaveLength(1);

    await renamePerson(repo, id, "Lex");
    await separateName(repo, id, "a example");
    expect(await summary()).toEqual([
      ["Lex", 9000, 2],
      ["A Example", -4000, 1],
    ]);
  });

  it("edits and deletes hand-added entries", async () => {
    await addEntry(repo, "Kim", { type: "borrowed", date: "2030-03-01", amountMinor: 1000, note: null });
    const [kim] = await loadLedger(repo);
    const id = kim!.entries[0]!.id;
    expect(await repo.updateEntry(id, kim!.id, { type: "borrowed", date: "2030-03-02", amountMinor: 2500, note: "cash" })).toBe(true);
    expect((await repo.entries())[0]).toMatchObject({ date: "2030-03-02", amountMinor: 2500, note: "cash", source: "manual" });
    expect(await repo.removeEntry(id)).toBe(true);
    expect(await repo.removeEntry(id)).toBe(false);
    expect(await loadLedger(repo)).toEqual([]);
    await addEntry(repo, "kim", { type: "lent", date: "2030-03-01", amountMinor: 1, note: null });
    expect((await loadLedger(repo))[0]!.id).toBe(kim!.id);
  });

  it("adds Splitwise entries, and counts one that is also a bank payment once", async () => {
    await payment("loans.lent", "2030-01-01", -10000, { counterparty: "Alex Example" });
    const splitwise = new DrizzleSplitwiseRepository(db);
    const loan = splitwiseExpense(1, { cost: "100.0", date: "2030-01-02T10:00:00Z" });
    const taxi = splitwiseExpense(2, { cost: "30.0", owed: "15.0", date: "2030-01-05T10:00:00Z" });
    const rupees = splitwiseExpense(3, { cost: "900.0", currency_code: "PKR", date: "2030-01-06T10:00:00Z" });
    const load = (...e: object[]) => importSplitwise(splitwise, parseSplitwiseExport(splitwiseFile(e)));

    expect(await load(loan, taxi, rupees)).toEqual({ added: 3, updated: 0, removed: 0, unchanged: 0, unreadable: 0 });
    const [alex] = await loadLedger(repo);
    expect(alex!.balances.map((b) => [b.currency, b.balanceMinor, b.splitwiseMinor])).toEqual([
      ["GBP", 11500, 11500],
      ["PKR", 90000, 90000],
    ]);
    expect(alex!.entries).toHaveLength(3);

    expect(await load(loan, taxi, rupees)).toMatchObject({ added: 0, unchanged: 3 });
    const later = "2030-02-01T00:00:00Z";
    expect(await load({ ...loan, deleted_at: later, updated_at: later }, { ...taxi, ...splitwiseExpense(2, { cost: "40.0", owed: "20.0" }), updated_at: later })).toMatchObject({ removed: 1, updated: 1 });
    // The bank payment stays when its Splitwise entry goes.
    expect((await loadLedger(repo))[0]!.balances[0]!.balanceMinor).toBe(12000);
  });
});
