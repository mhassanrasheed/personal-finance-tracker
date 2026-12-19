import { inArray } from "drizzle-orm";
import type { SplitwiseExpense, SplitwiseRepository } from "@/domain/splitwise";
import type { Database } from "../db/client";
import { splitwiseShares } from "../db/schema";

const BATCH = 500;

export class DrizzleSplitwiseRepository implements SplitwiseRepository {
  constructor(private readonly db: Database) {}

  async stored(): Promise<SplitwiseExpense[]> {
    const expenses = new Map<number, SplitwiseExpense>();
    for (const { splitwiseUpdatedAt, createdAt: _c, updatedAt: _u, ...share } of await this.db.select().from(splitwiseShares)) {
      const e = expenses.get(share.expenseId) ?? { id: share.expenseId, updatedAt: splitwiseUpdatedAt, shares: [] };
      e.shares.push(share);
      expenses.set(e.id, e);
    }
    return [...expenses.values()];
  }

  async replace(expenses: SplitwiseExpense[]): Promise<void> {
    const rows = expenses.flatMap((e) => e.shares.map((s) => ({ ...s, splitwiseUpdatedAt: e.updatedAt })));
    await this.db.transaction(async (tx) => {
      await tx.delete(splitwiseShares).where(
        inArray(
          splitwiseShares.expenseId,
          expenses.map((e) => e.id),
        ),
      );
      for (let i = 0; i < rows.length; i += BATCH) await tx.insert(splitwiseShares).values(rows.slice(i, i + BATCH));
    });
  }
}
