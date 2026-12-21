import { and, desc, eq, inArray, isNull, ne, or } from "drizzle-orm";
import { APP_TIME_ZONE } from "@/domain/importing";
import type { CardAccount, CardRepository, CardTransaction, KnownBalance } from "@/domain/cards";
import type { Database } from "../db/client";
import { accounts, balanceSnapshots, cardStatements, connections, institutions, transactions } from "../db/schema";

const ukDay = new Intl.DateTimeFormat("en-CA", { timeZone: APP_TIME_ZONE });

export class DrizzleCardRepository implements CardRepository {
  constructor(private readonly db: Database) {}

  async cards(): Promise<CardAccount[]> {
    const rows = await this.db
      .select({ id: accounts.id, name: accounts.displayName, institution: institutions.name, type: accounts.type, currency: accounts.currency })
      .from(accounts)
      .innerJoin(connections, eq(connections.id, accounts.connectionId))
      .innerJoin(institutions, eq(institutions.id, connections.institutionId))
      .where(and(or(eq(accounts.isLiability, true), inArray(accounts.type, ["credit_card", "flex"])), eq(accounts.isHidden, false), isNull(accounts.closedAt)));
    return rows.map((r) => ({ ...r, type: r.type === "flex" ? "flex" : "credit_card" }));
  }

  async transactions(accountIds: readonly string[]): Promise<CardTransaction[]> {
    if (accountIds.length === 0) return [];
    return this.db
      .select({ accountId: transactions.accountId, date: transactions.localDate, amountMinor: transactions.amountMinor, kind: transactions.kind })
      .from(transactions)
      .where(and(inArray(transactions.accountId, [...accountIds]), isNull(transactions.supersededById), ne(transactions.status, "reversed")));
  }

  async bankBalances(): Promise<KnownBalance[]> {
    const rows = await this.db
      .selectDistinctOn([balanceSnapshots.accountId], { accountId: balanceSnapshots.accountId, asOf: balanceSnapshots.asOf, currentMinor: balanceSnapshots.currentMinor })
      .from(balanceSnapshots)
      .innerJoin(accounts, eq(accounts.id, balanceSnapshots.accountId))
      .where(or(eq(accounts.isLiability, true), inArray(accounts.type, ["credit_card", "flex"])))
      .orderBy(balanceSnapshots.accountId, desc(balanceSnapshots.asOf));
    // Banks give a card's balance as negative while you owe money on it.
    return rows.map((r) => ({ accountId: r.accountId, date: ukDay.format(r.asOf), owedMinor: -r.currentMinor, source: "bank" as const }));
  }

  async statements(): Promise<KnownBalance[]> {
    const rows = await this.db.select().from(cardStatements);
    return rows.map((r) => ({ accountId: r.accountId, date: r.statementDate, owedMinor: r.owedMinor, source: "statement" as const }));
  }

  async saveStatement({ accountId, date, owedMinor }: Omit<KnownBalance, "source">): Promise<void> {
    await this.db
      .insert(cardStatements)
      .values({ accountId, statementDate: date, owedMinor })
      .onConflictDoUpdate({ target: cardStatements.accountId, set: { statementDate: date, owedMinor, updatedAt: new Date() } });
  }

  async removeStatement(accountId: string): Promise<void> {
    await this.db.delete(cardStatements).where(eq(cardStatements.accountId, accountId));
  }
}
