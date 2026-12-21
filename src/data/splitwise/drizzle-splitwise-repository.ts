import { inArray } from "drizzle-orm";
import type { SplitwiseExpense, SplitwiseRepository } from "@/domain/splitwise";
import type { Database } from "../db/client";
import { splitwiseBills, splitwiseShares } from "../db/schema";

const BATCH = 500;

export class DrizzleSplitwiseRepository implements SplitwiseRepository {
  constructor(private readonly db: Database) {}

  async stored(): Promise<SplitwiseExpense[]> {
    const [shares, bills] = await Promise.all([this.db.select().from(splitwiseShares), this.db.select().from(splitwiseBills)]);
    const expenses = new Map<number, SplitwiseExpense>();
    const expense = (id: number, updatedAt: Date) => {
      const e = expenses.get(id) ?? { id, updatedAt, bill: null, shares: [] };
      expenses.set(id, e);
      return e;
    };
    for (const { splitwiseUpdatedAt, createdAt: _c, updatedAt: _u, ...share } of shares) expense(share.expenseId, splitwiseUpdatedAt).shares.push(share);
    for (const { expenseId, splitwiseUpdatedAt, createdAt: _c, updatedAt: _u, ...bill } of bills) expense(expenseId, splitwiseUpdatedAt).bill = bill;
    return [...expenses.values()];
  }

  async replace(expenses: SplitwiseExpense[]): Promise<void> {
    const shares = expenses.flatMap((e) => e.shares.map((s) => ({ ...s, splitwiseUpdatedAt: e.updatedAt })));
    const bills = expenses.flatMap((e) => (e.bill ? [{ ...e.bill, expenseId: e.id, splitwiseUpdatedAt: e.updatedAt }] : []));
    const ids = expenses.map((e) => e.id);
    await this.db.transaction(async (tx) => {
      await tx.delete(splitwiseShares).where(inArray(splitwiseShares.expenseId, ids));
      await tx.delete(splitwiseBills).where(inArray(splitwiseBills.expenseId, ids));
      for (let i = 0; i < shares.length; i += BATCH) await tx.insert(splitwiseShares).values(shares.slice(i, i + BATCH));
      for (let i = 0; i < bills.length; i += BATCH) await tx.insert(splitwiseBills).values(bills.slice(i, i + BATCH));
    });
  }
}
