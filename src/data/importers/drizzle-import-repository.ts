import { createHash } from "node:crypto";
import { and, eq, inArray, isNull, ne } from "drizzle-orm";
import { exportsShareProviderIds, type ImportRepository, LiveAccountImportError, normaliseDescription, type StatementAccount, type StatementTransaction } from "@/domain/importing";
import type { Database } from "../db/client";
import { accounts, connections, importFiles, rawTransactions, transactions } from "../db/schema";

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const CHUNK = 500;

/** Stable JSON (sorted keys) so the same row always hashes the same. */
const canonical = (o: Record<string, string>) =>
  JSON.stringify(Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b))));

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

export class DrizzleImportRepository implements ImportRepository {
  constructor(private readonly db: Database) {}

  async hasImportedFile(fileHash: string): Promise<boolean> {
    const [row] = await this.db.select({ id: importFiles.id }).from(importFiles).where(eq(importFiles.sha256, fileHash));
    return row !== undefined;
  }

  /**
   * One "file import" connection per institution, and one account per product, created on first import.
   * Once a live connection has taken the account over (see DrizzleSyncRepository), Monzo exports go to the
   * live account (rows merge by id); other banks' exports are refused, as they would double up live history.
   */
  private async ensureAccount(tx: Tx, a: StatementAccount): Promise<string> {
    const live = await tx
      .select({ id: accounts.id })
      .from(accounts)
      .innerJoin(connections, eq(connections.id, accounts.connectionId))
      .where(and(eq(connections.institutionId, a.institutionId), ne(connections.integration, "file_import"), eq(accounts.type, a.type)));
    if (live.length > 0) {
      if (exportsShareProviderIds(a.institutionId) && live.length === 1) return live[0]!.id;
      throw new LiveAccountImportError(a.displayName);
    }

    let [conn] = await tx
      .select({ id: connections.id })
      .from(connections)
      .where(and(eq(connections.institutionId, a.institutionId), eq(connections.integration, "file_import")));
    if (!conn) {
      [conn] = await tx
        .insert(connections)
        .values({ institutionId: a.institutionId, integration: "file_import" })
        .returning({ id: connections.id });
    }
    // The main product keeps the plain id so accounts created before products existed still match.
    const externalId = a.product ? `file:${a.institutionId}:${a.product}` : `file:${a.institutionId}`;
    await tx
      .insert(accounts)
      .values({ connectionId: conn!.id, externalId, type: a.type, displayName: a.displayName, isLiability: a.isLiability })
      .onConflictDoNothing();
    const [acc] = await tx
      .select({ id: accounts.id })
      .from(accounts)
      .where(and(eq(accounts.connectionId, conn!.id), eq(accounts.externalId, externalId)));
    return acc!.id;
  }

  /** The account a statement belongs to, without creating anything. */
  private async findAccount(a: StatementAccount): Promise<string | null> {
    const live = await this.db
      .select({ id: accounts.id })
      .from(accounts)
      .innerJoin(connections, eq(connections.id, accounts.connectionId))
      .where(and(eq(connections.institutionId, a.institutionId), ne(connections.integration, "file_import"), eq(accounts.type, a.type)));
    if (live.length === 1) return live[0]!.id;
    const externalId = a.product ? `file:${a.institutionId}:${a.product}` : `file:${a.institutionId}`;
    const [acc] = await this.db
      .select({ id: accounts.id })
      .from(accounts)
      .innerJoin(connections, eq(connections.id, accounts.connectionId))
      .where(and(eq(connections.institutionId, a.institutionId), eq(connections.integration, "file_import"), eq(accounts.externalId, externalId)));
    return acc?.id ?? null;
  }

  async fillMissingCountries(account: StatementAccount, rows: { externalId: string; merchantCountry: string }[]): Promise<number> {
    const accountId = await this.findAccount(account);
    if (!accountId) return 0;
    const byCountry = new Map<string, string[]>();
    for (const r of rows) byCountry.set(r.merchantCountry, [...(byCountry.get(r.merchantCountry) ?? []), r.externalId]);
    let changed = 0;
    for (const [country, ids] of byCountry) {
      for (let i = 0; i < ids.length; i += CHUNK) {
        const done = await this.db
          .update(transactions)
          .set({ merchantCountry: country, updatedAt: new Date() })
          .where(and(eq(transactions.accountId, accountId), isNull(transactions.merchantCountry), inArray(transactions.externalId, ids.slice(i, i + CHUNK))))
          .returning({ id: transactions.id });
        changed += done.length;
      }
    }
    return changed;
  }

  async saveImport(input: {
    account: StatementAccount;
    format: string;
    fileName: string;
    fileHash: string;
    transactions: StatementTransaction[];
  }): Promise<{ inserted: number; duplicates: number }> {
    return this.db.transaction(async (tx) => {
      const accountId = await this.ensureAccount(tx, input.account);
      await tx.insert(importFiles).values({
        accountId,
        kind: input.format,
        fileName: input.fileName,
        sha256: input.fileHash,
        rowCount: input.transactions.length,
      });

      let inserted = 0;
      for (let i = 0; i < input.transactions.length; i += CHUNK) {
        const chunk = input.transactions.slice(i, i + CHUNK);
        const raws = await tx
          .insert(rawTransactions)
          .values(
            chunk.map((t) => ({
              accountId,
              externalId: t.externalId,
              payload: t.raw,
              payloadHash: sha256(canonical(t.raw)),
            })),
          )
          .onConflictDoNothing()
          .returning({ id: rawTransactions.id, externalId: rawTransactions.externalId });
        const rawIds = new Map(raws.map((r) => [r.externalId, r.id]));

        const rows = await tx
          .insert(transactions)
          .values(
            chunk.map((t) => ({
              accountId,
              externalId: t.externalId,
              rawTransactionId: rawIds.get(t.externalId) ?? null,
              status: "booked" as const,
              occurredAt: t.occurredAt,
              localDate: t.localDate,
              amountMinor: t.amountMinor,
              currency: t.currency,
              originalAmountMinor: t.originalAmountMinor ?? null,
              originalCurrency: t.originalCurrency ?? null,
              descriptionRaw: t.descriptionRaw,
              description: t.description,
              counterparty: t.counterparty ?? null,
              providerCategory: t.providerCategory ?? null,
              merchantCountry: t.merchantCountry ?? null,
              fingerprint: sha256([accountId, t.localDate, t.amountMinor, normaliseDescription(t.description)].join("|")),
            })),
          )
          .onConflictDoNothing()
          .returning({ id: transactions.id });
        inserted += rows.length;
      }
      return { inserted, duplicates: input.transactions.length - inserted };
    });
  }
}
