import { createHash } from "node:crypto";
import { and, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import type { ConnectionStatus, Integration } from "@/domain/model/values";
import type { ProviderAccount, ProviderBalance, ProviderPot } from "@/domain/ports/provider-adapter";
import { exportsShareProviderIds, normaliseDescription } from "@/domain/importing";
import type { ConnectionForSync, StoredPending, SyncRepository, SyncResult, SyncTransaction, SyncTrigger } from "@/domain/sync";
import type { Database } from "../db/client";
import { accounts, balanceSnapshots, connections, potBalances, pots, rawTransactions, syncRuns, transactions } from "../db/schema";

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const CHUNK = 500;

/** Stable JSON (sorted keys, recursively) so an unchanged record always hashes the same. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => a.localeCompare(b));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

export class DrizzleSyncRepository implements SyncRepository {
  constructor(private readonly db: Database) {}

  async getConnection(connectionId: string): Promise<ConnectionForSync | null> {
    const [c] = await this.db
      .select({
        id: connections.id,
        integration: connections.integration,
        status: connections.status,
        secretRef: connections.secretRef,
        lastSuccessAt: connections.lastSuccessAt,
      })
      .from(connections)
      .where(eq(connections.id, connectionId));
    return c ?? null;
  }

  async startRun(connectionId: string, trigger: SyncTrigger): Promise<string> {
    const [run] = await this.db.insert(syncRuns).values({ connectionId, trigger }).returning({ id: syncRuns.id });
    return run!.id;
  }

  async finishRun(runId: string, r: SyncResult): Promise<void> {
    await this.db
      .update(syncRuns)
      .set({
        finishedAt: new Date(),
        status: r.status === "needs_reauth" ? "failed" : r.status,
        fetchedCount: r.fetched,
        insertedCount: r.inserted,
        updatedCount: r.updated,
        error: r.error ?? null,
      })
      .where(eq(syncRuns.id, runId));
  }

  async recordOutcome(
    connectionId: string,
    o: { at: Date; succeeded: boolean; status?: ConnectionStatus; error?: string },
  ): Promise<void> {
    await this.db
      .update(connections)
      .set({
        lastAttemptAt: o.at,
        ...(o.succeeded
          ? { lastSuccessAt: o.at, lastError: null, consecutiveFailures: 0 }
          : { lastError: o.error ?? null, consecutiveFailures: sql`${connections.consecutiveFailures} + 1` }),
        ...(o.status && { status: o.status }),
        updatedAt: new Date(),
      })
      .where(eq(connections.id, connectionId));
  }

  async upsertAccounts(connectionId: string, list: ProviderAccount[]): Promise<Map<string, string>> {
    const ids = new Map<string, string>();
    for (const a of list) {
      await this.adoptImportedAccount(connectionId, a);
      const [row] = await this.db
        .insert(accounts)
        .values({
          connectionId,
          externalId: a.externalId,
          type: a.type,
          currency: a.currency,
          displayName: a.displayName,
          isLiability: a.isLiability,
          sortCode: a.sortCode ?? null,
          accountNumberLast4: a.accountNumberLast4 ?? null,
          cardLast4: a.cardLast4 ?? null,
        })
        .onConflictDoUpdate({
          target: [accounts.connectionId, accounts.externalId],
          // Names stay as the person may have renamed them; only masked identifiers are refreshed.
          set: {
            sortCode: a.sortCode ?? null,
            accountNumberLast4: a.accountNumberLast4 ?? null,
            cardLast4: a.cardLast4 ?? null,
            updatedAt: new Date(),
          },
        })
        .returning({ id: accounts.id });
      ids.set(a.externalId, row!.id);
    }
    return ids;
  }

  /**
   * If this bank's account was first filled from CSV exports, the live connection takes that account over
   * instead of starting a second one (only when exactly one imported account of the same type exists).
   * - Monzo exports carry the API's transaction ids, so overlapping rows simply merge by id.
   * - Other banks' exports can't be matched row for row, so the account remembers the last imported day
   *   (`imported_through`) and live syncs skip everything up to it. Nothing is counted twice.
   */
  private async adoptImportedAccount(connectionId: string, a: ProviderAccount): Promise<void> {
    const [existing] = await this.db
      .select({ id: accounts.id })
      .from(accounts)
      .where(and(eq(accounts.connectionId, connectionId), eq(accounts.externalId, a.externalId)));
    if (existing) return;
    const [conn] = await this.db.select({ institutionId: connections.institutionId }).from(connections).where(eq(connections.id, connectionId));
    if (!conn) return;
    const candidates = await this.db
      .select({ id: accounts.id })
      .from(accounts)
      .innerJoin(connections, eq(connections.id, accounts.connectionId))
      .where(
        and(
          eq(connections.institutionId, conn.institutionId),
          eq(connections.integration, "file_import"),
          eq(accounts.type, a.type),
        ),
      );
    if (candidates.length !== 1) return;
    const accountId = candidates[0]!.id;
    let importedThrough: string | null = null;
    if (!exportsShareProviderIds(conn.institutionId)) {
      const [last] = await this.db
        .select({ day: sql<string | null>`max(${transactions.localDate})` })
        .from(transactions)
        .where(eq(transactions.accountId, accountId));
      importedThrough = last?.day ?? null;
    }
    await this.db
      .update(accounts)
      .set({ connectionId, externalId: a.externalId, importedThrough, updatedAt: new Date() })
      .where(eq(accounts.id, accountId));
  }

  async saveBalances(source: Integration, list: { accountId: string; balance: ProviderBalance }[]): Promise<void> {
    if (list.length === 0) return;
    await this.db
      .insert(balanceSnapshots)
      .values(
        list.map(({ accountId, balance: b }) => ({
          accountId,
          asOf: b.asOf,
          currentMinor: b.currentMinor,
          availableMinor: b.availableMinor ?? null,
          creditLimitMinor: b.creditLimitMinor ?? null,
          currency: b.currency,
          source,
        })),
      )
      .onConflictDoNothing();
  }

  async savePots(list: { accountId: string; pot: ProviderPot }[], day: string): Promise<void> {
    if (list.length === 0) return;
    await this.db.transaction(async (tx) => {
      const saved = await tx
        .insert(pots)
        .values(
          list.map(({ accountId, pot: p }) => ({
            accountId,
            externalId: p.externalId,
            name: p.name,
            currency: p.currency,
            balanceMinor: p.balanceMinor,
            goalMinor: p.goalMinor ?? null,
            closed: p.closed,
          })),
        )
        .onConflictDoUpdate({
          target: [pots.accountId, pots.externalId],
          set: {
            name: sql`excluded.name`,
            currency: sql`excluded.currency`,
            balanceMinor: sql`excluded.balance_minor`,
            goalMinor: sql`excluded.goal_minor`,
            closed: sql`excluded.closed`,
            updatedAt: sql`now()`,
          },
        })
        .returning({ id: pots.id, balanceMinor: pots.balanceMinor });
      await tx
        .insert(potBalances)
        .values(saved.map((p) => ({ potId: p.id, day, balanceMinor: p.balanceMinor })))
        .onConflictDoUpdate({ target: [potBalances.potId, potBalances.day], set: { balanceMinor: sql`excluded.balance_minor` } });
    });
  }

  async setPotsError(connectionId: string, error: string | null): Promise<void> {
    await this.db.update(connections).set({ potsError: error }).where(eq(connections.id, connectionId));
  }

  async upsertTransactions(
    accountId: string,
    runId: string,
    rows: SyncTransaction[],
  ): Promise<{ inserted: number; updated: number; externalIds: Map<SyncTransaction, string> }> {
    const [account] = await this.db.select({ importedThrough: accounts.importedThrough }).from(accounts).where(eq(accounts.id, accountId));
    const cutover = account?.importedThrough;
    if (cutover) rows = rows.filter((r) => r.localDate > cutover);
    const externalIds = new Map<SyncTransaction, string>();
    for (const r of rows) externalIds.set(r, r.externalId ?? `hash:${sha256(r.dedupKey)}`);
    let inserted = 0;
    let updated = 0;

    await this.db.transaction(async (tx) => {
      for (let i = 0; i < rows.length; i += CHUNK) {
        const chunk = rows.slice(i, i + CHUNK);
        const raws = await tx
          .insert(rawTransactions)
          .values(
            chunk.map((r) => ({
              accountId,
              externalId: externalIds.get(r)!,
              payload: r.raw ?? {},
              payloadHash: sha256(canonical(r.raw)),
              syncRunId: runId,
            })),
          )
          .onConflictDoUpdate({
            target: [rawTransactions.accountId, rawTransactions.externalId],
            set: {
              payload: sql`excluded.payload`,
              payloadHash: sql`excluded.payload_hash`,
              syncRunId: sql`excluded.sync_run_id`,
              lastSeenAt: new Date(),
            },
          })
          .returning({ id: rawTransactions.id, externalId: rawTransactions.externalId });
        const rawIds = new Map(raws.map((r) => [r.externalId, r.id]));

        const result = await tx
          .insert(transactions)
          .values(
            chunk.map((r) => {
              const externalId = externalIds.get(r)!;
              return {
                accountId,
                externalId,
                rawTransactionId: rawIds.get(externalId) ?? null,
                status: r.status,
                occurredAt: r.occurredAt,
                bookedOn: r.bookedOn,
                localDate: r.localDate,
                amountMinor: r.amountMinor,
                currency: r.currency,
                originalAmountMinor: r.originalAmountMinor,
                originalCurrency: r.originalCurrency,
                descriptionRaw: r.descriptionRaw,
                description: r.description,
                counterparty: r.counterparty,
                providerCategory: r.providerCategory,
                merchantCountry: r.merchantCountry,
                fingerprint: sha256([accountId, r.localDate, r.amountMinor, normaliseDescription(r.description)].join("|")),
              };
            }),
          )
          .onConflictDoUpdate({
            target: [transactions.accountId, transactions.externalId],
            // Provider facts only: the person's category, notes and review state are left alone.
            set: {
              status: sql`excluded.status`,
              occurredAt: sql`excluded.occurred_at`,
              bookedOn: sql`excluded.booked_on`,
              localDate: sql`excluded.local_date`,
              amountMinor: sql`excluded.amount_minor`,
              originalAmountMinor: sql`excluded.original_amount_minor`,
              originalCurrency: sql`excluded.original_currency`,
              descriptionRaw: sql`excluded.description_raw`,
              description: sql`excluded.description`,
              counterparty: sql`excluded.counterparty`,
              providerCategory: sql`excluded.provider_category`,
              merchantCountry: sql`excluded.merchant_country`,
              fingerprint: sql`excluded.fingerprint`,
              updatedAt: new Date(),
            },
            // Skip the write entirely when nothing the provider controls has changed.
            setWhere: sql`(${transactions.status}, ${transactions.amountMinor}, ${transactions.bookedOn}, ${transactions.descriptionRaw}, ${transactions.occurredAt}, ${transactions.merchantCountry})
              IS DISTINCT FROM (excluded.status, excluded.amount_minor, excluded.booked_on, excluded.description_raw, excluded.occurred_at, excluded.merchant_country)`,
          })
          .returning({ inserted: sql<boolean>`(xmax = 0)` });
        for (const r of result) {
          if (r.inserted) inserted++;
          else updated++;
        }
      }
    });
    return { inserted, updated, externalIds };
  }

  async pendingSince(accountId: string, since: Date): Promise<StoredPending[]> {
    return this.db
      .select({
        id: transactions.id,
        externalId: transactions.externalId,
        amountMinor: transactions.amountMinor,
        occurredAt: transactions.occurredAt,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.accountId, accountId),
          eq(transactions.status, "pending"),
          isNull(transactions.supersededById),
          gte(transactions.occurredAt, since),
        ),
      );
  }

  async markSettled(accountId: string, pendingId: string, bookedExternalId: string): Promise<void> {
    const [booked] = await this.db
      .select({ id: transactions.id, notes: transactions.notes })
      .from(transactions)
      .where(and(eq(transactions.accountId, accountId), eq(transactions.externalId, bookedExternalId)));
    if (!booked) return;
    const [pending] = await this.db
      .update(transactions)
      .set({ supersededById: booked.id, updatedAt: new Date() })
      .where(and(eq(transactions.id, pendingId), eq(transactions.status, "pending")))
      .returning({ notes: transactions.notes });
    // The pending row is hidden from now on, so a note written on it moves along.
    if (pending?.notes && !booked.notes) await this.db.update(transactions).set({ notes: pending.notes }).where(eq(transactions.id, booked.id));
  }

  async markDropped(pendingIds: string[]): Promise<void> {
    if (pendingIds.length === 0) return;
    await this.db
      .update(transactions)
      .set({ status: "reversed", updatedAt: new Date() })
      .where(and(inArray(transactions.id, pendingIds), eq(transactions.status, "pending")));
  }
}
