import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { DrizzleConnectionRepository } from "../../src/data/connections";
import type { Database } from "../../src/data/db/client";
import { accounts, connections, transactions } from "../../src/data/db/schema";
import { EncryptedCredentialStore } from "../../src/data/encryption/encrypted-credential-store";
import { readCsvStatement } from "../../src/data/importers/csv-statement-reader";
import { DrizzleImportRepository } from "../../src/data/importers/drizzle-import-repository";
import { DrizzleReferenceDataRepository } from "../../src/data/repositories/drizzle-reference-data-repository";
import { DrizzleSyncRepository } from "../../src/data/sync/drizzle-sync-repository";
import { storeConnection } from "../../src/domain/connections";
import { importStatement, LiveAccountImportError } from "../../src/domain/importing";
import type { Integration, ProviderAdapter, ProviderTransaction } from "../../src/domain/ports/provider-adapter";
import { seedReferenceData } from "../../src/domain/reference-data";
import { syncConnection } from "../../src/domain/sync";
import { createTestDb } from "../helpers/db";

// Everything below is invented.
const fixture = (name: string) => readFileSync(join(import.meta.dirname, "..", "fixtures", "synthetic", name));

function fakeAdapter(integration: Integration, accountId: string, txs: ProviderTransaction[]): ProviderAdapter {
  return {
    integration,
    listAccounts: async () => [{ externalId: accountId, type: "current", currency: "GBP", displayName: "Live", isLiability: false }],
    fetchBalances: async () => [],
    fetchTransactions: async (_c, _a, w) => ({ transactions: txs, completeFrom: w.since }),
    consentStatus: async () => ({ status: "active" }),
  };
}

const liveTx = (id: string, amountMinor: number, day: string): ProviderTransaction => ({
  accountExternalId: "acc_fake_live",
  externalId: id,
  status: "booked",
  occurredAt: new Date(`${day}T10:00:00Z`),
  amountMinor,
  currency: "GBP",
  description: "Example",
  raw: { id },
});

describe("live connection taking over CSV-imported accounts (PGlite)", () => {
  let db: Database;
  let deps: { repo: DrizzleConnectionRepository; credentials: EncryptedCredentialStore };
  let syncRepo: DrizzleSyncRepository;

  beforeEach(async () => {
    ({ db } = await createTestDb());
    await seedReferenceData(new DrizzleReferenceDataRepository(db));
    deps = { repo: new DrizzleConnectionRepository(db), credentials: new EncryptedCredentialStore(db, randomBytes(32)) };
    syncRepo = new DrizzleSyncRepository(db);
  });

  const countFor = async (accountId: string) => (await db.select().from(transactions).where(eq(transactions.accountId, accountId))).length;

  it("Monzo: the live account takes over the imported one and overlapping transactions merge by id", async () => {
    await importStatement(readCsvStatement("monzo.csv", fixture("monzo.csv")), new DrizzleImportRepository(db));
    const [imported] = await db.select().from(accounts);
    const before = await countFor(imported!.id);

    const id = await storeConnection(deps, "monzo", "monzo_api", { accessToken: "fake" });
    const adapter = fakeAdapter("monzo_api", "acc_fake_live", [liveTx("tx_synthetic_0001", -320, "2030-03-01"), liveTx("tx_fake_new", -999, "2030-04-02")]);
    await syncConnection({ repo: syncRepo, credentials: deps.credentials, adapter }, id, "initial");

    const all = await db.select().from(accounts);
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ id: imported!.id, connectionId: id, externalId: "acc_fake_live" });
    expect(await countFor(imported!.id)).toBe(before + 1);

    // A later Monzo CSV lands in the live account and adds nothing it already has.
    const again = await importStatement(
      { ...readCsvStatement("monzo-later.csv", fixture("monzo.csv")), fileHash: "different-file" },
      new DrizzleImportRepository(db),
    );
    expect(again).toMatchObject({ inserted: 0 });
    expect(await db.select().from(accounts)).toHaveLength(1);
    expect((await db.select().from(connections).where(eq(connections.integration, "file_import"))).length).toBe(1);
  });

  it("banks without shared ids: the live account takes over, skipping days the CSVs already cover", async () => {
    await importStatement(readCsvStatement("starling.csv", fixture("starling.csv")), new DrizzleImportRepository(db));
    const [imported] = await db.select().from(accounts);
    const before = await countFor(imported!.id);
    const [row] = await db.select({ last: sql<string>`max(${transactions.localDate})::text` }).from(transactions);
    const last = row!.last;

    const id = await storeConnection(deps, "starling", "starling_pat", { accessToken: "fake" });
    const adapter = fakeAdapter("starling_pat", "acc_fake_live", [
      liveTx("feed_fake_old", -300, last), // same day as the last CSV row: skipped
      liveTx("feed_fake_new", -999, "2031-01-05"), // after it: kept
    ]);
    await syncConnection({ repo: syncRepo, credentials: deps.credentials, adapter }, id, "initial");

    const all = await db.select().from(accounts);
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ id: imported!.id, connectionId: id, importedThrough: last });
    expect(await countFor(imported!.id)).toBe(before + 1);

    // A later export for that bank would double up live history, so it's refused.
    await expect(
      importStatement({ ...readCsvStatement("starling-later.csv", fixture("starling.csv")), fileHash: "different-file" }, new DrizzleImportRepository(db)),
    ).rejects.toBeInstanceOf(LiveAccountImportError);
  });
});
