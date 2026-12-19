import { and, between, eq, isNull, ne, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { DashboardRepository, DashboardRow } from "@/domain/dashboard";
import type { Database } from "../db/client";
import { accounts, categories, transactions } from "../db/schema";

export class DrizzleDashboardRepository implements DashboardRepository {
  constructor(private readonly db: Database) {}

  async rowsBetween(from: string, to: string): Promise<DashboardRow[]> {
    const parent = alias(categories, "parent");
    return this.db
      .select({
        localDate: transactions.localDate,
        amountMinor: transactions.amountMinor,
        kind: transactions.kind,
        // Children roll up into their top-level category.
        categoryId: sql<string | null>`coalesce(${parent.id}, ${categories.id})`,
        categoryName: sql<string | null>`coalesce(${parent.name}, ${categories.name})`,
        categoryIsSpending: categories.isSpending,
      })
      .from(transactions)
      .innerJoin(accounts, eq(accounts.id, transactions.accountId))
      .leftJoin(categories, eq(categories.id, transactions.categoryId))
      .leftJoin(parent, eq(parent.id, categories.parentId))
      .where(
        and(
          between(transactions.localDate, from, to),
          isNull(transactions.supersededById),
          ne(transactions.status, "reversed"),
          eq(accounts.isHidden, false),
        ),
      );
  }
}
