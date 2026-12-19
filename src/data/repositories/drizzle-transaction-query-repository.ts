import { and, asc, count, desc, eq, gt, gte, ilike, inArray, isNull, lt, lte, ne, or, type SQL, sql, sum } from "drizzle-orm";
import {
  type AccountOption,
  KIND_GROUPS,
  monthRange,
  type TransactionFilter,
  type TransactionPage,
  type TransactionQueryRepository,
} from "@/domain/transactions";
import type { Database } from "../db/client";
import { accounts, categories, transactionLinks, transactions } from "../db/schema";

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
      conditions.push(or(ilike(transactions.description, p), ilike(transactions.counterparty, p)));
    }
    if (f.accountId) conditions.push(eq(transactions.accountId, f.accountId));
    if (f.month) {
      const { from, to } = monthRange(f.month);
      conditions.push(gte(transactions.localDate, from), lte(transactions.localDate, to));
    }
    if (f.direction === "in") conditions.push(gt(transactions.amountMinor, 0));
    if (f.direction === "out") conditions.push(lt(transactions.amountMinor, 0));
    if (f.type) conditions.push(inArray(transactions.kind, [...KIND_GROUPS[f.type].kinds]));
    return and(...conditions);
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
          providerCategory: transactions.providerCategory,
          kind: transactions.kind,
          needsReview: transactions.needsReview,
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
        .where(where)
        .orderBy(desc(transactions.localDate), desc(transactions.occurredAt), asc(transactions.id))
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
    return {
      items: rows,
      total: totals?.n ?? 0,
      totalInMinor: Number(totals?.totalIn ?? 0),
      totalOutMinor: Number(totals?.totalOut ?? 0),
    };
  }

  async accounts(): Promise<AccountOption[]> {
    return this.db
      .select({ id: accounts.id, name: accounts.displayName })
      .from(accounts)
      .where(eq(accounts.isHidden, false))
      .orderBy(asc(accounts.displayName));
  }
}
