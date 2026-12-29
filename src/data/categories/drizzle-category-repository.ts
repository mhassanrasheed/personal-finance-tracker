import { and, asc, count, eq, inArray, isNull, ne } from "drizzle-orm";
import type { CategoryRepository, ManagedCategory } from "@/domain/categories";
import type { Database } from "../db/client";
import { budgets, categories, categoryRules, merchants, transactions, transactionSplits } from "../db/schema";

/** After the app's own, which are numbered from 0. */
const YOURS_SORT_ORDER = 1000;

export class DrizzleCategoryRepository implements CategoryRepository {
  constructor(private readonly db: Database) {}

  async list(): Promise<ManagedCategory[]> {
    const [rows, counts, limits] = await Promise.all([
      this.db
        .select({ id: categories.id, slug: categories.slug, name: categories.name, parentId: categories.parentId, isSpending: categories.isSpending, isSystem: categories.isSystem })
        .from(categories)
        .where(isNull(categories.archivedAt))
        .orderBy(asc(categories.sortOrder), asc(categories.name)),
      this.db
        .select({ categoryId: transactions.categoryId, n: count() })
        .from(transactions)
        .where(and(isNull(transactions.supersededById), ne(transactions.status, "reversed")))
        .groupBy(transactions.categoryId),
      this.db.select({ categoryId: budgets.categoryId }).from(budgets),
    ]);
    const paymentsIn = new Map(counts.map((c) => [c.categoryId, c.n]));
    const limited = new Set(limits.map((l) => l.categoryId));
    return rows.map((r) => ({ ...r, payments: paymentsIn.get(r.id) ?? 0, hasLimit: limited.has(r.id) }));
  }

  async add(category: { slug: string; name: string; parentId: string | null; isSpending: boolean }): Promise<void> {
    await this.db.insert(categories).values({ ...category, sortOrder: YOURS_SORT_ORDER });
  }

  async rename(id: string, name: string): Promise<void> {
    await this.db.update(categories).set({ name, updatedAt: new Date() }).where(eq(categories.id, id));
  }

  remove(id: string, moveToId: string): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const found = await tx
        .select({ id: categories.id, isSystem: categories.isSystem })
        .from(categories)
        .where(and(inArray(categories.id, [id, moveToId]), isNull(categories.archivedAt)))
        .for("update");
      if (found.length !== 2 || found.find((c) => c.id === id)!.isSystem) return false;
      const now = new Date();
      await tx.update(transactions).set({ categoryId: moveToId, updatedAt: now }).where(eq(transactions.categoryId, id));
      await tx.update(transactionSplits).set({ categoryId: moveToId }).where(eq(transactionSplits.categoryId, id));
      await tx.update(categoryRules).set({ categoryId: moveToId, updatedAt: now }).where(eq(categoryRules.categoryId, id));
      await tx.update(merchants).set({ defaultCategoryId: moveToId, updatedAt: now }).where(eq(merchants.defaultCategoryId, id));
      await tx.delete(budgets).where(eq(budgets.categoryId, id));
      await tx.delete(categories).where(eq(categories.id, id));
      return true;
    });
  }
}
