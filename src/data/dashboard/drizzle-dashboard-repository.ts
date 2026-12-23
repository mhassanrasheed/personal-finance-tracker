import { and, between, count, eq, isNull, ne, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { DashboardRepository, DashboardRow } from "@/domain/dashboard";
import type { Database } from "../db/client";
import { accounts, categories, pots, rawTransactions, transactions } from "../db/schema";
import { potRef } from "../pots/pot-ref";

export class DrizzleDashboardRepository implements DashboardRepository {
  constructor(private readonly db: Database) {}

  async rowsBetween(from: string, to: string): Promise<DashboardRow[]> {
    const parent = alias(categories, "parent");
    return this.db
      .select({
        id: transactions.id,
        localDate: transactions.localDate,
        amountMinor: transactions.amountMinor,
        kind: transactions.kind,
        // Children roll up into their top-level category.
        categoryId: sql<string | null>`coalesce(${parent.id}, ${categories.id})`,
        categoryName: sql<string | null>`coalesce(${parent.name}, ${categories.name})`,
        categorySlug: sql<string | null>`coalesce(${parent.slug}, ${categories.slug})`,
        categoryLeafSlug: categories.slug,
        categoryIsSpending: categories.isSpending,
        potId: pots.id,
        description: transactions.description,
        account: accounts.displayName,
      })
      .from(transactions)
      .innerJoin(accounts, eq(accounts.id, transactions.accountId))
      .leftJoin(categories, eq(categories.id, transactions.categoryId))
      .leftJoin(parent, eq(parent.id, categories.parentId))
      .leftJoin(rawTransactions, eq(rawTransactions.id, transactions.rawTransactionId))
      .leftJoin(pots, and(eq(pots.accountId, transactions.accountId), eq(pots.externalId, potRef)))
      .where(
        and(
          between(transactions.localDate, from, to),
          isNull(transactions.supersededById),
          ne(transactions.status, "reversed"),
          eq(accounts.isHidden, false),
        ),
      );
  }

  async reviewCount(): Promise<number> {
    const [row] = await this.db
      .select({ n: count() })
      .from(transactions)
      .where(and(eq(transactions.needsReview, true), isNull(transactions.supersededById), ne(transactions.status, "reversed")));
    return row?.n ?? 0;
  }
}
