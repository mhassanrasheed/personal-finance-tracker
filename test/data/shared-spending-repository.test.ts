import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import type { Database } from "../../src/data/db/client";
import { accounts, categories, connections, splitwiseBills, transactions } from "../../src/data/db/schema";
import { DrizzleLoanRepository } from "../../src/data/loans";
import { DrizzleReferenceDataRepository } from "../../src/data/repositories/drizzle-reference-data-repository";
import { DrizzleSharedSpendingRepository } from "../../src/data/shared-spending";
import { DrizzleSplitwiseRepository } from "../../src/data/splitwise";
import { loadLedger } from "../../src/domain/loans";
import { seedReferenceData } from "../../src/domain/reference-data";
import { linkPayment, loadSharedSpending, unlinkPayment } from "../../src/domain/shared-spending";
import { importSplitwise, parseSplitwiseExport } from "../../src/domain/splitwise";
import { splitwiseExpense, splitwiseFile } from "../helpers/splitwise";

describe("DrizzleSharedSpendingRepository (PGlite)", () => {
  let db: Database;
  let repo: DrizzleSharedSpendingRepository;
  let accountId: string;
  let n = 0;

  beforeEach(async () => {
    ({ db } = await createTestDbWithData());
    repo = new DrizzleSharedSpendingRepository(db);
  });

  async function createTestDbWithData() {
    const { createTestDb } = await import("../helpers/db");
    const t = await createTestDb();
    await seedReferenceData(new DrizzleReferenceDataRepository(t.db));
    const [c] = await t.db.insert(connections).values({ institutionId: "starling", integration: "starling_pat" }).returning();
    const [a] = await t.db.insert(accounts).values({ connectionId: c!.id, externalId: "a", type: "current", displayName: "Current" }).returning();
    accountId = a!.id;
    return t;
  }

  async function payment(localDate: string, amountMinor: number, slug: string | null, x: Partial<typeof transactions.$inferInsert> = {}) {
    const [c] = slug ? await db.select().from(categories).where(eq(categories.slug, slug)) : [];
    const id = `t${++n}`;
    const [t] = await db
      .insert(transactions)
      .values({ accountId, externalId: id, status: "booked", occurredAt: new Date(`${localDate}T12:00:00Z`), localDate, amountMinor, currency: "GBP", description: "EXAMPLE SHOP", descriptionRaw: "x", fingerprint: id, kind: "card_purchase", categoryId: c?.id, counterparty: "Alex Example", ...x })
      .returning();
    return t!.id;
  }

  const load = (...e: object[]) => importSplitwise(new DrizzleSplitwiseRepository(db), parseSplitwiseExport(splitwiseFile(e)));

  it("reads payments that could be bills, without transfers, loans, cash, refunds or replaced rows", async () => {
    const kept = await payment("2030-01-05", -3000, "groceries", { originalAmountMinor: -3500, originalCurrency: "EUR" });
    await payment("2030-01-05", -3000, null, { kind: "bank_transfer_out" });
    await payment("2030-01-05", -3000, "loans.lent", { kind: "bank_transfer_out" });
    await payment("2030-01-05", -3000, "transfers");
    for (const kind of ["cash_withdrawal", "remittance", "internal_transfer", "card_repayment"] as const) await payment("2030-01-05", -3000, null, { kind });
    await payment("2030-01-05", 3000, "groceries", { kind: "refund" });
    await payment("2030-01-05", -3000, "groceries", { status: "reversed" });
    await payment("2030-01-05", -3000, "groceries", { supersededById: kept });
    const rows = await repo.payments();
    expect(rows.find((r) => r.id === kept)).toEqual({ id: kept, date: "2030-01-05", amountMinor: 3000, currency: "GBP", originalAmountMinor: 3500, originalCurrency: "EUR", description: "EXAMPLE SHOP", account: "Current" });
    expect(rows).toHaveLength(2);
    expect(await repo.firstDay()).toBe("2030-01-05");
  });

  it("stores bills from an import, filed under the app's top-level categories", async () => {
    await load(
      splitwiseExpense(1, { cost: "30.0", owed: "20.0", category: { id: 1, name: "Dining out" } }),
      splitwiseExpense(2, { cost: "30.0", owed: "10.0", to: 2, category: { id: 2, name: "General" } }),
      splitwiseExpense(3, { payment: true }),
    );
    const bills = await repo.bills();
    expect(bills.map((b) => [b.id, b.paidMinor, b.owedMinor, b.category?.slug])).toEqual([
      [1, 3000, 1000, "eating-out"],
      [2, 0, 1000, "shared"],
    ]);
    expect(await new DrizzleSplitwiseRepository(db).stored()).toHaveLength(3);
  });

  it("matches, unlinks and links by hand, and leaves the loans ledger as it was", async () => {
    const loans = new DrizzleLoanRepository(db);
    await load(splitwiseExpense(1, { cost: "30.0", owed: "20.0", date: "2030-01-05T12:00:00Z" }));
    const before = await loadLedger(loans);
    const paid = await payment("2030-01-06", -3000, "groceries");
    const other = await payment("2030-01-20", -2990, "groceries");

    expect((await loadSharedSpending(repo)).payments.get(paid)?.shareMinor).toBe(1000);
    await unlinkPayment(repo, paid);
    expect((await loadSharedSpending(repo)).payments.size).toBe(0);
    await linkPayment(repo, other, 1);
    const shared = await loadSharedSpending(repo);
    expect([...shared.payments.keys()]).toEqual([other]);
    expect(await repo.links()).toEqual(expect.arrayContaining([{ transactionId: paid, expenseId: null }, { transactionId: other, expenseId: 1 }]));

    expect(await loadLedger(loans)).toEqual(before);
    await db.delete(splitwiseBills);
    expect(await loadLedger(loans)).toEqual(before);
  });
});
