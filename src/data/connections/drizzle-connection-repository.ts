import { and, asc, count, desc, eq, inArray, isNull, max, min, ne, or, sql } from "drizzle-orm";
import type { ConnectionRepository, ConnectionSummary, OtherAccount } from "@/domain/connections";
import { APP_TIME_ZONE } from "@/domain/importing";
import type { Integration } from "@/domain/model/values";
import type { Database } from "../db/client";
import { accounts, balanceSnapshots, connections, importFiles, institutions, transactions } from "../db/schema";

export class DrizzleConnectionRepository implements ConnectionRepository {
  constructor(private readonly db: Database) {}

  async list(): Promise<ConnectionSummary[]> {
    const rows = await this.db
      .select({
        id: connections.id,
        institutionId: connections.institutionId,
        institutionName: institutions.name,
        integration: connections.integration,
        status: connections.status,
        lastSuccessAt: connections.lastSuccessAt,
        lastAttemptAt: connections.lastAttemptAt,
        lastError: connections.lastError,
        consecutiveFailures: connections.consecutiveFailures,
      })
      .from(connections)
      .innerJoin(institutions, eq(institutions.id, connections.institutionId))
      .where(and(ne(connections.integration, "file_import"), ne(connections.integration, "manual")))
      .orderBy(asc(institutions.name));
    if (rows.length === 0) return [];

    const accs = await this.db
      .select({
        id: accounts.id,
        connectionId: accounts.connectionId,
        displayName: accounts.displayName,
        type: accounts.type,
        currency: accounts.currency,
        isLiability: accounts.isLiability,
      })
      .from(accounts)
      .where(and(inArray(accounts.connectionId, rows.map((r) => r.id)), eq(accounts.isHidden, false)))
      .orderBy(asc(accounts.displayName));

    const latest = new Map<string, number>();
    if (accs.length > 0) {
      const snaps = await this.db
        .selectDistinctOn([balanceSnapshots.accountId], {
          accountId: balanceSnapshots.accountId,
          currentMinor: balanceSnapshots.currentMinor,
        })
        .from(balanceSnapshots)
        .where(inArray(balanceSnapshots.accountId, accs.map((a) => a.id)))
        .orderBy(balanceSnapshots.accountId, desc(balanceSnapshots.asOf));
      for (const s of snaps) latest.set(s.accountId, s.currentMinor);
    }

    return rows.map((r) => ({
      ...r,
      accounts: accs
        .filter((a) => a.connectionId === r.id)
        .map(({ connectionId: _, ...a }) => ({ ...a, balanceMinor: latest.get(a.id) ?? null })),
    }));
  }

  async listOtherAccounts(): Promise<OtherAccount[]> {
    return this.db
      .select({
        id: accounts.id,
        displayName: accounts.displayName,
        institutionName: institutions.name,
        isHidden: accounts.isHidden,
        transactions: count(transactions.id),
        firstDay: min(transactions.localDate),
        lastDay: max(transactions.localDate),
        lastImportedOn: sql<string | null>`(
          select to_char(max(${importFiles.importedAt}) at time zone ${APP_TIME_ZONE}, 'YYYY-MM-DD') from ${importFiles} where ${importFiles.accountId} = ${accounts.id}
        )`,
      })
      .from(accounts)
      .innerJoin(connections, eq(connections.id, accounts.connectionId))
      .innerJoin(institutions, eq(institutions.id, connections.institutionId))
      .leftJoin(transactions, and(eq(transactions.accountId, accounts.id), isNull(transactions.supersededById), ne(transactions.status, "reversed")))
      .where(or(inArray(connections.integration, ["file_import", "manual"]), eq(accounts.isHidden, true)))
      .groupBy(accounts.id, institutions.id)
      .orderBy(asc(accounts.displayName));
  }

  async findByInstitution(institutionId: string, integration: Integration) {
    const [row] = await this.db
      .select({ id: connections.id, secretRef: connections.secretRef })
      .from(connections)
      .where(and(eq(connections.institutionId, institutionId), eq(connections.integration, integration)));
    return row ?? null;
  }

  async create(institutionId: string, integration: Integration, secretRef: string): Promise<string> {
    const [row] = await this.db
      .insert(connections)
      .values({ institutionId, integration, secretRef })
      .returning({ id: connections.id });
    return row!.id;
  }

  async reconnect(connectionId: string, secretRef: string): Promise<void> {
    await this.db
      .update(connections)
      .set({ secretRef, status: "active", lastError: null, consecutiveFailures: 0, updatedAt: new Date() })
      .where(eq(connections.id, connectionId));
  }

  async disconnect(connectionId: string): Promise<{ secretRef: string | null }> {
    const [before] = await this.db
      .select({ secretRef: connections.secretRef })
      .from(connections)
      .where(eq(connections.id, connectionId));
    await this.db
      .update(connections)
      .set({ secretRef: null, status: "disabled", updatedAt: new Date() })
      .where(eq(connections.id, connectionId));
    return { secretRef: before?.secretRef ?? null };
  }
}
