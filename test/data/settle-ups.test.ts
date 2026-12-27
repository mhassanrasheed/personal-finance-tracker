import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { DrizzleCategorisationRepository } from "../../src/data/categorisation";
import { DrizzleDashboardRepository } from "../../src/data/dashboard";
import type { Database } from "../../src/data/db/client";
import { accounts, categories, categoryRules, connections, merchants, sharedBillLinks, transactions } from "../../src/data/db/schema";
import { DrizzleLoanRepository, DrizzleSettleUpRepository } from "../../src/data/loans";
import { DrizzleReferenceDataRepository } from "../../src/data/repositories/drizzle-reference-data-repository";
import { DrizzleReviewRepository } from "../../src/data/review";
import { DrizzleSharedSpendingRepository } from "../../src/data/shared-spending";
import { DrizzleSplitwiseRepository } from "../../src/data/splitwise";
import { categoriseTransactions } from "../../src/domain/categorisation";
import { isMoneyIn, spendOf } from "../../src/domain/dashboard";
import { confirmLoanPayment, keepAsFiled, loadLedger, loadLoanSuggestions } from "../../src/domain/loans";
import { seedReferenceData } from "../../src/domain/reference-data";
import { loadSharedSpending, sharedDashboard } from "../../src/domain/shared-spending";
import { importSplitwise, parseSplitwiseExport } from "../../src/domain/splitwise";
import { createTestDb } from "../helpers/db";
import { splitwiseExpense, splitwiseFile } from "../helpers/splitwise";

describe("Splitwise settle-ups and bank payments", () => {
  let db: Database;
  let accountId: string;
  let n = 0;

  beforeEach(async () => {
    ({ db } = await createTestDb());
    await seedReferenceData(new DrizzleReferenceDataRepository(db));
    const [c] = await db.insert(connections).values({ institutionId: "starling", integration: "starling_pat" }).returning();
    accountId = (await db.insert(accounts).values({ connectionId: c!.id, externalId: "a", type: "current", displayName: "Current" }).returning())[0]!.id;
  });

  async function payment(localDate: string, amountMinor: number, x: Partial<typeof transactions.$inferInsert> = {}) {
    const id = `t${++n}`;
    const [t] = await db
      .insert(transactions)
      .values({ accountId, externalId: id, status: "booked", occurredAt: new Date(`${localDate}T12:00:00Z`), localDate, amountMinor, currency: "GBP", description: "ALEX EXAMPLE", descriptionRaw: "x", fingerprint: id, kind: amountMinor < 0 ? "bank_transfer_out" : "income", kindSource: "rule", counterparty: "Alex Example", ...x })
      .returning();
    return t!.id;
  }
  const load = (...e: object[]) => importSplitwise(new DrizzleSplitwiseRepository(db), parseSplitwiseExport(splitwiseFile(e)));
  const file = (redo = false) => categoriseTransactions(new DrizzleCategorisationRepository(db), { redo });
  const row = async (id: string) => {
    const [r] = await db
      .select({ slug: categories.slug, source: transactions.categorySource, needsReview: transactions.needsReview })
      .from(transactions)
      .leftJoin(categories, eq(categories.id, transactions.categoryId))
      .where(eq(transactions.id, id));
    return r!;
  };
  const totals = async () => {
    const shared = await loadSharedSpending(new DrizzleSharedSpendingRepository(db));
    const rows = await sharedDashboard(new DrizzleDashboardRepository(db), shared).rowsBetween("2030-01-01", "2030-12-31");
    return { spent: rows.reduce((s, r) => s + spendOf(r), 0), in: rows.filter(isMoneyIn).reduce((s, r) => s + r.amountMinor, 0) };
  };
  /** Alex paid a £40 dinner; half was mine. */
  const dinner = splitwiseExpense(1, { cost: "40.0", owed: "20.0", to: 2, date: "2030-01-05T12:00:00Z" });
  /** I paid Alex back £20. */
  const settled = splitwiseExpense(2, { cost: "20.0", to: 1, payment: true, date: "2030-01-10T12:00:00Z" });
  const suggestions = () => loadLoanSuggestions(new DrizzleSettleUpRepository(db));

  it("counts a bill a friend paid once, not again when I pay them back", async () => {
    await payment("2030-01-01", -100, { description: "SHOP", counterparty: null, kind: "card_purchase" });
    await load(dinner, settled);
    const id = await payment("2030-01-11", -2000);
    await file();
    expect(await row(id)).toEqual({ slug: "loans.repaying", source: "rule", needsReview: false });
    expect(await totals()).toEqual({ spent: 2100, in: 0 });
    for (const redo of [false, true, true]) {
      await file(redo);
      expect((await row(id)).slug).toBe("loans.repaying");
    }
    const [alex] = await loadLedger(new DrizzleLoanRepository(db));
    expect(alex!.balances).toMatchObject([{ currency: "GBP", balanceMinor: 0 }]);
    expect(await suggestions()).toEqual([]);
  });

  it("doesn't count a friend paying me back as income", async () => {
    await load(splitwiseExpense(3, { cost: "20.0", to: 2, payment: true, date: "2030-01-10T12:00:00Z" }));
    const id = await payment("2030-01-10", 2000);
    await file();
    expect((await row(id)).slug).toBe("loans.paid-back-to-you");
    expect((await totals()).in).toBe(0);
  });

  it("never overrides what I filed, a shop rule, or a payment I linked to a bill", async () => {
    await load(settled);
    const [housing] = await db.select().from(categories).where(eq(categories.slug, "housing"));
    const mine = await payment("2030-01-10", -2000, { categoryId: housing!.id, categorySource: "user" });
    await file(true);
    expect((await row(mine)).slug).toBe("housing");
    expect(await suggestions()).toEqual([]);

    await db.delete(transactions);
    const [m] = await db.insert(merchants).values({ normalisedKey: "alex example", displayName: "Alex" }).onConflictDoUpdate({ target: merchants.normalisedKey, set: { displayName: "Alex" } }).returning();
    const [rule] = await db.insert(categoryRules).values({ matchType: "merchant", pattern: m!.id, merchantId: m!.id, categoryId: housing!.id, priority: 10, source: "user" }).returning();
    const ruled = await payment("2030-01-10", -2000);
    await file();
    expect((await row(ruled)).slug).toBe("housing");
    expect(await suggestions()).toMatchObject([{ reason: "settle_up" }]);

    await db.delete(transactions);
    await db.delete(categoryRules).where(eq(categoryRules.id, rule!.id));
    await load(splitwiseExpense(9, { cost: "20.0", owed: "10.0", date: "2030-01-10T12:00:00Z" }));
    const bill = await payment("2030-01-10", -2000);
    await db.insert(sharedBillLinks).values({ transactionId: bill, expenseId: 9 });
    await file();
    expect((await row(bill)).slug).toBe("other");
  });

  it("asks about an unknown name, and remembers the answer", async () => {
    await load(settled);
    const id = await payment("2030-01-10", -2000, { counterparty: "A EXAMPLE", description: "A EXAMPLE" });
    await file();
    expect((await row(id)).slug).toBe("other");
    const [s] = await suggestions();
    expect(s).toMatchObject({ payment: { id }, reason: "settle_up" });

    await confirmLoanPayment({ loans: new DrizzleLoanRepository(db), settleUps: new DrizzleSettleUpRepository(db), review: new DrizzleReviewRepository(db) }, { paymentId: id, personId: s!.options[0]!.personId, type: "repaying" });
    await file();
    expect(await row(id)).toMatchObject({ slug: "loans.repaying", source: "user" });
    const ledger = await loadLedger(new DrizzleLoanRepository(db));
    expect(ledger).toHaveLength(1);
    expect(ledger[0]).toMatchObject({ name: "Alex Example", entries: [{ splitwise: {} }] });

    // The next settle-up to that name needs no asking.
    await load(settled, splitwiseExpense(4, { cost: "35.0", to: 1, payment: true, date: "2030-02-10T12:00:00Z" }));
    const next = await payment("2030-02-10", -3500, { counterparty: "A EXAMPLE", description: "A EXAMPLE" });
    await file();
    expect((await row(next)).slug).toBe("loans.repaying");
  });

  it("hints at money from someone in Loans, until I say to keep it", async () => {
    await load(dinner);
    const id = await payment("2030-03-01", 1500);
    await file();
    expect((await row(id)).slug).toBe("income");
    expect(await suggestions()).toMatchObject([{ payment: { id }, reason: "known_person", options: [{ type: "borrowed" }] }]);
    await keepAsFiled({ settleUps: new DrizzleSettleUpRepository(db), review: new DrizzleReviewRepository(db) }, id);
    expect(await suggestions()).toEqual([]);
    expect(await row(id)).toMatchObject({ slug: "income", source: "user" });
  });
});
