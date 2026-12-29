import { and, eq, gt, gte, inArray, isNull, lt, max, ne } from "drizzle-orm";
import type { BankRepayment, Pay, SafeToSpendRepository, SpendAccount } from "@/domain/safe-to-spend";
import type { Database } from "../db/client";
import { accounts, categories, transactions } from "../db/schema";

const live = and(isNull(transactions.supersededById), ne(transactions.status, "reversed"));

export class DrizzleSafeToSpendRepository implements SafeToSpendRepository {
  constructor(private readonly db: Database) {}

  async accounts(): Promise<SpendAccount[]> {
    return this.db
      .select({ id: accounts.id, name: accounts.displayName, currency: accounts.currency, through: max(transactions.localDate) })
      .from(accounts)
      .leftJoin(transactions, and(eq(transactions.accountId, accounts.id), live))
      .where(and(eq(accounts.type, "current"), eq(accounts.isLiability, false), eq(accounts.isHidden, false), isNull(accounts.closedAt)))
      .groupBy(accounts.id)
      .orderBy(accounts.displayName);
  }

  async pay(from: string): Promise<Pay[]> {
    return this.db
      .select({ accountId: transactions.accountId, date: transactions.localDate, amountMinor: transactions.amountMinor })
      .from(transactions)
      .innerJoin(categories, eq(categories.id, transactions.categoryId))
      .where(and(eq(categories.slug, "income.salary"), gt(transactions.amountMinor, 0), gte(transactions.localDate, from), live))
      .orderBy(transactions.localDate);
  }

  async repayments(from: string): Promise<BankRepayment[]> {
    const rows = await this.db
      .select({ accountId: transactions.accountId, date: transactions.localDate, amountMinor: transactions.amountMinor, kind: transactions.kind })
      .from(transactions)
      .where(and(inArray(transactions.kind, ["card_repayment", "flex_repayment"]), lt(transactions.amountMinor, 0), gte(transactions.localDate, from), live))
      .orderBy(transactions.localDate);
    return rows.map((r) => ({ ...r, amountMinor: -r.amountMinor, kind: r.kind as BankRepayment["kind"] }));
  }
}
