import { and, asc, eq, isNull } from "drizzle-orm";
import type { BudgetCategory, BudgetRepository } from "@/domain/budgets";
import type { Database } from "../db/client";
import { budgets, categories } from "../db/schema";

/** Categories that can have a limit: top-level, spending, still in use. */
const canHaveLimit = and(isNull(categories.parentId), eq(categories.isSpending, true), isNull(categories.archivedAt));

/** Limits apply to every month, so only the rows with no month are used. */
export class DrizzleBudgetRepository implements BudgetRepository {
  constructor(private readonly db: Database) {}

  categories(): Promise<BudgetCategory[]> {
    return this.db
      .select({ id: categories.id, name: categories.name, limitMinor: budgets.amountMinor })
      .from(categories)
      .leftJoin(budgets, and(eq(budgets.categoryId, categories.id), isNull(budgets.month)))
      .where(canHaveLimit)
      .orderBy(asc(categories.sortOrder), asc(categories.name));
  }

  async setLimit(categoryId: string, limitMinor: number): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      // The unique index treats every empty month as different, so locking the category is what stops
      // two saves at once from adding two limits.
      const [category] = await tx
        .select({ id: categories.id })
        .from(categories)
        .where(and(eq(categories.id, categoryId), canHaveLimit))
        .for("update");
      if (!category) return false;
      const updated = await tx
        .update(budgets)
        .set({ amountMinor: limitMinor, updatedAt: new Date() })
        .where(and(eq(budgets.categoryId, categoryId), isNull(budgets.month)))
        .returning({ id: budgets.id });
      if (updated.length === 0) await tx.insert(budgets).values({ categoryId, amountMinor: limitMinor });
      return true;
    });
  }

  async removeLimit(categoryId: string): Promise<void> {
    await this.db.delete(budgets).where(and(eq(budgets.categoryId, categoryId), isNull(budgets.month)));
  }
}
