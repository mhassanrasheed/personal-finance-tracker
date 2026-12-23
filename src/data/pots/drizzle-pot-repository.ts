import { and, eq, gte, isNotNull, isNull, max, min, ne, sql } from "drizzle-orm";
import type { PotRepository, PotSnapshot, PotTransfer, StoredPot } from "@/domain/pots";
import type { Database } from "../db/client";
import { accounts, connections, institutions, potBalances, pots, rawTransactions, transactions } from "../db/schema";
import { potRef } from "./pot-ref";

export class DrizzlePotRepository implements PotRepository {
  constructor(private readonly db: Database) {}

  async pots(): Promise<StoredPot[]> {
    const last = this.db.select({ potId: potBalances.potId, day: max(potBalances.day).as("day") }).from(potBalances).groupBy(potBalances.potId).as("last");
    const rows = await this.db
      .select({
        id: pots.id,
        name: pots.name,
        account: accounts.displayName,
        currency: pots.currency,
        balanceMinor: pots.balanceMinor,
        goalMinor: pots.goalMinor,
        closed: pots.closed,
        asOf: sql<string | null>`${last.day}::text`,
        updatedAt: pots.updatedAt,
      })
      .from(pots)
      .innerJoin(accounts, eq(accounts.id, pots.accountId))
      .leftJoin(last, eq(last.potId, pots.id))
      .where(eq(accounts.isHidden, false));
    return rows.map(({ updatedAt, ...p }) => ({ ...p, asOf: p.asOf ?? updatedAt.toISOString().slice(0, 10) }));
  }

  async transfers(from: string): Promise<PotTransfer[]> {
    return this.db
      .select({ potId: pots.id, localDate: transactions.localDate, amountMinor: transactions.amountMinor })
      .from(transactions)
      .innerJoin(rawTransactions, eq(rawTransactions.id, transactions.rawTransactionId))
      .innerJoin(pots, and(eq(pots.accountId, transactions.accountId), eq(pots.externalId, potRef)))
      .where(and(gte(transactions.localDate, from), isNull(transactions.supersededById), ne(transactions.status, "reversed")));
  }

  async snapshots(): Promise<PotSnapshot[]> {
    return this.db.select({ potId: potBalances.potId, day: sql<string>`${potBalances.day}::text`, balanceMinor: potBalances.balanceMinor }).from(potBalances);
  }

  async unavailable(): Promise<{ bank: string; reason: string }[]> {
    const rows = await this.db
      .select({ bank: institutions.name, reason: connections.potsError })
      .from(connections)
      .innerJoin(institutions, eq(institutions.id, connections.institutionId))
      .where(isNotNull(connections.potsError));
    return rows.map((r) => ({ bank: r.bank, reason: r.reason! }));
  }

  async historyFrom(): Promise<string | null> {
    // Only accounts that hold pots: their history is what pot balances can be worked back over.
    const [row] = await this.db
      .select({ day: sql<string | null>`${min(transactions.localDate)}::text` })
      .from(transactions)
      .where(sql`${transactions.accountId} in (select ${pots.accountId} from ${pots})`);
    return row?.day ?? null;
  }
}
