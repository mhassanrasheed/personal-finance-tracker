import { and, asc, count, desc, eq, gt, gte, ilike, inArray, isNull, lt, lte, ne, or, type SQL, sql, sum } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { explainFiling } from "@/domain/categorisation";
import {
  type AccountOption,
  type CategoryFilterOption,
  type DayTotal,
  KIND_GROUPS,
  monthRange,
  type TransactionFilter,
  type TransactionPage,
  type TransactionQueryRepository,
} from "@/domain/transactions";
import type { Database } from "../db/client";
import { ruleName } from "../categorisation/drizzle-rule-repository";
import { accounts, categories, categoryRules, merchants, transactionLinks, transactions } from "../db/schema";

/** Escape % and _ so a search for "50%" matches literally. */
const likePattern = (s: string) => `%${s.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

export class DrizzleTransactionQueryRepository implements TransactionQueryRepository {
  constructor(private readonly db: Database) {}

  private where(f: TransactionFilter): SQL | undefined {
    const conditions: (SQL | undefined)[] = [
      // Pending rows replaced by their booked version are history, not current transactions.
      isNull(transactions.supersededById),
      // Card authorisations that were released never took money.
      ne(transactions.status, "reversed"),
    ];
    if (f.search) {
      const p = likePattern(f.search);
      conditions.push(or(ilike(transactions.description, p), ilike(transactions.counterparty, p), ilike(transactions.notes, p)));
    }
    if (f.accountId) conditions.push(eq(transactions.accountId, f.accountId));
    if (f.month) {
      const { from, to } = monthRange(f.month);
      conditions.push(gte(transactions.localDate, from), lte(transactions.localDate, to));
    }
    if (f.from) conditions.push(gte(transactions.localDate, f.from));
    if (f.to) conditions.push(lte(transactions.localDate, f.to));
    if (f.ids) conditions.push(f.ids.length ? inArray(transactions.id, [...f.ids]) : sql`false`);
    if (f.direction === "in") conditions.push(gt(transactions.amountMinor, 0));
    if (f.direction === "out") conditions.push(lt(transactions.amountMinor, 0));
    if (f.type) conditions.push(inArray(transactions.kind, [...KIND_GROUPS[f.type].kinds]));
    if (f.ruleId) conditions.push(eq(transactions.categoryRuleId, f.ruleId));
    if (f.categoryId) {
      const children = this.db.select({ id: categories.id }).from(categories).where(eq(categories.parentId, f.categoryId));
      conditions.push(or(eq(transactions.categoryId, f.categoryId), inArray(transactions.categoryId, children)));
    }
    return and(...conditions);
  }

  /** Totals for the days on a page, over every matching row, as a day can run over two pages. */
  private async dayTotals(where: SQL | undefined, days: string[]): Promise<DayTotal[]> {
    if (days.length === 0) return [];
    const rows = await this.db
      .select({ day: transactions.localDate, total: sum(transactions.amountMinor), count: count() })
      .from(transactions)
      .where(and(where, inArray(transactions.localDate, days)))
      .groupBy(transactions.localDate)
      .orderBy(desc(transactions.localDate));
    return rows.map((r) => ({ day: r.day, totalMinor: Number(r.total ?? 0), count: r.count }));
  }

  async list(filter: TransactionFilter, limit: number, offset: number): Promise<TransactionPage> {
    const where = this.where(filter);
    const [rows, [totals]] = await Promise.all([
      this.db
        .select({
          id: transactions.id,
          localDate: transactions.localDate,
          description: transactions.description,
          counterparty: transactions.counterparty,
          amountMinor: transactions.amountMinor,
          currency: transactions.currency,
          originalAmountMinor: transactions.originalAmountMinor,
          originalCurrency: transactions.originalCurrency,
          accountName: accounts.displayName,
          categoryName: categories.name,
          categoryId: transactions.categoryId,
          providerCategory: transactions.providerCategory,
          kind: transactions.kind,
          needsReview: transactions.needsReview,
          note: transactions.notes,
          categorySlug: categories.slug,
          categorySource: transactions.categorySource,
          kindSource: transactions.kindSource,
          merchantId: transactions.merchantId,
          ruleId: transactions.categoryRuleId,
          ruleSource: categoryRules.source,
          ruleName,
          // The account on the other side of a linked transfer, if any.
          linkedAccountName: sql<string | null>`(
            select oa.display_name
            from ${transactionLinks} l
            join ${transactions} o on o.id = case when l.from_transaction_id = ${transactions.id} then l.to_transaction_id else l.from_transaction_id end
            join ${accounts} oa on oa.id = o.account_id
            where l.from_transaction_id = ${transactions.id} or l.to_transaction_id = ${transactions.id}
            limit 1
          )`,
        })
        .from(transactions)
        .innerJoin(accounts, eq(accounts.id, transactions.accountId))
        .leftJoin(categories, eq(categories.id, transactions.categoryId))
        .leftJoin(categoryRules, eq(categoryRules.id, transactions.categoryRuleId))
        .leftJoin(merchants, eq(merchants.id, categoryRules.merchantId))
        .where(where)
        .orderBy(
          ...(filter.sort === "category" ? [sql`${categories.name} asc nulls last`] : []),
          ...(filter.sort === "amount" ? [sql`abs(${transactions.amountMinor}) desc`] : []),
          desc(transactions.localDate),
          desc(transactions.occurredAt),
          asc(transactions.id),
        )
        .limit(limit)
        .offset(offset),
      this.db
        .select({
          n: count(),
          totalIn: sum(sql`case when ${transactions.amountMinor} > 0 then ${transactions.amountMinor} else 0 end`),
          totalOut: sum(sql`case when ${transactions.amountMinor} < 0 then ${transactions.amountMinor} else 0 end`),
        })
        .from(transactions)
        .where(where),
    ]);
    const byDate = (filter.sort ?? "date") === "date";
    return {
      items: rows.map(({ categorySlug, categorySource, kindSource, merchantId, ruleId, ruleSource, ruleName: name, ...t }) => ({
        ...t,
        filedBy: explainFiling({
          ...t,
          categorySlug,
          categorySource,
          kindFromCategory: kindSource === "default",
          hasMerchant: merchantId !== null,
          rule: ruleId && ruleSource ? { id: ruleId, name, source: ruleSource } : null,
        }),
      })),
      days: byDate ? await this.dayTotals(where, [...new Set(rows.map((r) => r.localDate))]) : [],
      total: totals?.n ?? 0,
      totalInMinor: Number(totals?.totalIn ?? 0),
      totalOutMinor: Number(totals?.totalOut ?? 0),
    };
  }

  async saveNote(transactionId: string, note: string | null): Promise<boolean> {
    const rows = await this.db.update(transactions).set({ notes: note, updatedAt: new Date() }).where(eq(transactions.id, transactionId)).returning({ id: transactions.id });
    return rows.length === 1;
  }

  async accounts(): Promise<AccountOption[]> {
    return this.db
      .select({ id: accounts.id, name: accounts.displayName })
      .from(accounts)
      .where(eq(accounts.isHidden, false))
      .orderBy(asc(accounts.displayName));
  }

  async categories(): Promise<CategoryFilterOption[]> {
    const parent = alias(categories, "parent");
    const rows = await this.db
      .select({ id: categories.id, name: categories.name, parentName: parent.name })
      .from(categories)
      .leftJoin(parent, eq(parent.id, categories.parentId))
      .where(isNull(categories.archivedAt));
    return rows
      .map((r) => ({ id: r.id, label: r.parentName ? `${r.parentName} › ${r.name}` : r.name }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }
}
