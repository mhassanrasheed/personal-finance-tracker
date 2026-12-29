import { and, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { APP_TIME_ZONE } from "@/domain/importing";
import type { AccountReading, DayMove, HeldAccount, InvestmentValue, NetWorthRepository } from "@/domain/net-worth";
import type { Database } from "../db/client";
import { accountBalances, accounts, balanceSnapshots, connections, institutions, investmentValues, transactions } from "../db/schema";

const HOLDS_MONEY = ["current", "savings", "wallet"] as const;

export class DrizzleNetWorthRepository implements NetWorthRepository {
  constructor(private readonly db: Database) {}

  async accounts(): Promise<HeldAccount[]> {
    return this.db
      .select({ id: accounts.id, name: accounts.displayName, institution: institutions.name, currency: accounts.currency })
      .from(accounts)
      .innerJoin(connections, eq(connections.id, accounts.connectionId))
      .innerJoin(institutions, eq(institutions.id, connections.institutionId))
      .where(and(eq(accounts.isLiability, false), inArray(accounts.type, [...HOLDS_MONEY]), eq(accounts.isHidden, false), isNull(accounts.closedAt)))
      .orderBy(accounts.displayName);
  }

  async moves(accountIds: readonly string[]): Promise<(DayMove & { accountId: string })[]> {
    if (accountIds.length === 0) return [];
    return this.db
      .select({ accountId: transactions.accountId, day: transactions.localDate, amountMinor: sql<number>`sum(${transactions.amountMinor})`.mapWith(Number) })
      .from(transactions)
      .where(and(inArray(transactions.accountId, [...accountIds]), isNull(transactions.supersededById), ne(transactions.status, "reversed")))
      .groupBy(transactions.accountId, transactions.localDate);
  }

  async bankBalances(): Promise<AccountReading[]> {
    // Written into the query, not passed as a parameter: distinct on and order by must be the same expression.
    const day = sql<string>`to_char(${balanceSnapshots.asOf} at time zone ${sql.raw(`'${APP_TIME_ZONE}'`)}, 'YYYY-MM-DD')`;
    return this.db
      .selectDistinctOn([balanceSnapshots.accountId, day], { accountId: balanceSnapshots.accountId, day, valueMinor: balanceSnapshots.currentMinor })
      .from(balanceSnapshots)
      .orderBy(balanceSnapshots.accountId, day, desc(balanceSnapshots.asOf));
  }

  async enteredBalances(): Promise<AccountReading[]> {
    return this.db.select({ accountId: accountBalances.accountId, day: accountBalances.day, valueMinor: accountBalances.balanceMinor }).from(accountBalances);
  }

  async saveBalance({ accountId, day, valueMinor }: AccountReading): Promise<void> {
    await this.db
      .insert(accountBalances)
      .values({ accountId, day, balanceMinor: valueMinor })
      .onConflictDoUpdate({ target: [accountBalances.accountId, accountBalances.day], set: { balanceMinor: valueMinor, updatedAt: new Date() } });
  }

  async removeBalance(accountId: string, day: string): Promise<void> {
    await this.db.delete(accountBalances).where(and(eq(accountBalances.accountId, accountId), eq(accountBalances.day, day)));
  }

  async investmentValues(): Promise<InvestmentValue[]> {
    return this.db
      .select({ id: investmentValues.id, name: investmentValues.name, day: investmentValues.day, valueMinor: investmentValues.valueMinor })
      .from(investmentValues)
      .orderBy(investmentValues.name, investmentValues.day);
  }

  async saveInvestmentValue({ name, day, valueMinor }: Omit<InvestmentValue, "id">): Promise<void> {
    await this.db
      .insert(investmentValues)
      .values({ name, day, valueMinor })
      .onConflictDoUpdate({ target: [investmentValues.name, investmentValues.day], set: { valueMinor, updatedAt: new Date() } });
  }

  async removeInvestmentValue(id: string): Promise<void> {
    await this.db.delete(investmentValues).where(eq(investmentValues.id, id));
  }
}
