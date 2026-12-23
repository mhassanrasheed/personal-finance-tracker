import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import type { Database } from "../../src/data/db/client";
import { DrizzleDashboardRepository } from "../../src/data/dashboard";
import { accounts, balanceSnapshots, categories, connections, potBalances, syncRuns, transactions } from "../../src/data/db/schema";
import { DrizzlePotRepository } from "../../src/data/pots";
import { EncryptedCredentialStore } from "../../src/data/encryption/encrypted-credential-store";
import { DrizzleReferenceDataRepository } from "../../src/data/repositories/drizzle-reference-data-repository";
import { DrizzleSyncRepository } from "../../src/data/sync/drizzle-sync-repository";
import {
  type ProviderAccount,
  type ProviderAdapter,
  type ProviderCredentials,
  type ProviderPot,
  type ProviderTransaction,
  PotsUnavailableError,
  ReauthRequiredError,
} from "../../src/domain/ports/provider-adapter";
import { seedReferenceData } from "../../src/domain/reference-data";
import { syncConnection } from "../../src/domain/sync";
import { createTestDb } from "../helpers/db";

// Everything below is invented: fake tokens, fake accounts, fake merchants.
const ACCOUNTS: ProviderAccount[] = [
  { externalId: "acc_synthetic_current", type: "current", currency: "GBP", displayName: "Current", isLiability: false, accountNumberLast4: "0000" },
  { externalId: "acc_synthetic_card", type: "credit_card", currency: "GBP", displayName: "Card", isLiability: true },
];

class FakeAdapter implements ProviderAdapter {
  readonly integration = "monzo_api" as const;
  txs: ProviderTransaction[] = [];
  failWith: Error | null = null;
  refreshed = 0;
  seenTokens: string[] = [];
  pots: ProviderPot[] = [];
  potsFail: Error | null = null;

  async fetchPots() {
    if (this.potsFail) throw this.potsFail;
    return this.pots;
  }

  async listAccounts(creds: ProviderCredentials) {
    this.seenTokens.push(creds.accessToken);
    if (this.failWith) throw this.failWith;
    return ACCOUNTS;
  }
  async fetchBalances() {
    return [{ accountExternalId: "acc_synthetic_current", asOf: new Date("2030-03-10T00:00:00Z"), currentMinor: 12345, currency: "GBP" }];
  }
  async fetchTransactions(_c: ProviderCredentials, accountExternalId: string) {
    return this.txs.filter((t) => t.accountExternalId === accountExternalId);
  }
  async consentStatus() {
    return { status: "active" as const };
  }
  async refresh(creds: ProviderCredentials): Promise<ProviderCredentials> {
    this.refreshed++;
    return { ...creds, accessToken: "fake-access-token-2", expiresAt: new Date("2030-03-11T00:00:00Z") };
  }
}

const tx = (over: Partial<ProviderTransaction>): ProviderTransaction => ({
  accountExternalId: "acc_synthetic_current",
  externalId: "tx_synthetic_1",
  status: "booked",
  occurredAt: new Date("2030-03-05T12:00:00Z"),
  amountMinor: -320,
  currency: "GBP",
  description: "EXAMPLE COFFEE CO",
  raw: { id: over.externalId ?? "tx_synthetic_1" },
  ...over,
});

describe("syncConnection on Postgres (PGlite)", () => {
  let db: Database;
  let store: EncryptedCredentialStore;
  let repo: DrizzleSyncRepository;
  let adapter: FakeAdapter;
  let connectionId: string;
  const now = () => new Date("2030-03-10T00:00:00Z");
  const run = () => syncConnection({ repo, credentials: store, adapter, now }, connectionId, "manual");
  const rows = () => db.select().from(transactions);

  beforeEach(async () => {
    ({ db } = await createTestDb());
    await seedReferenceData(new DrizzleReferenceDataRepository(db));
    store = new EncryptedCredentialStore(db, randomBytes(32));
    repo = new DrizzleSyncRepository(db);
    adapter = new FakeAdapter();
    const secretRef = await store.save({ accessToken: "fake-access-token-1", expiresAt: new Date("2030-04-01T00:00:00Z") });
    const [c] = await db.insert(connections).values({ institutionId: "monzo", integration: "monzo_api", secretRef }).returning();
    connectionId = c!.id;
  });

  it("stores accounts, a balance and transactions, then does nothing on a repeat sync", async () => {
    adapter.txs = [tx({}), tx({ externalId: "tx_synthetic_2", accountExternalId: "acc_synthetic_card", amountMinor: -1500 })];
    expect(await run()).toMatchObject({ status: "succeeded", accounts: 2, fetched: 2, inserted: 2, updated: 0 });
    expect(await db.select().from(accounts)).toHaveLength(2);
    expect(await db.select().from(balanceSnapshots)).toHaveLength(1);

    expect(await run()).toMatchObject({ status: "succeeded", inserted: 0, updated: 0 });
    expect(await rows()).toHaveLength(2);
    const [c] = await db.select().from(connections).where(eq(connections.id, connectionId));
    expect(c).toMatchObject({ status: "active", consecutiveFailures: 0, lastError: null });
    expect(c!.lastSuccessAt).toEqual(now());
    expect(await db.select().from(syncRuns)).toHaveLength(2);
  });

  it("updates a pending row in place when it settles under the same id, keeping the person's category", async () => {
    adapter.txs = [tx({ status: "pending", amountMinor: -300 })];
    await run();
    const [cat] = await db.select().from(categories).limit(1);
    await db.update(transactions).set({ categoryId: cat!.id, notes: "my note" });

    adapter.txs = [tx({ status: "booked", amountMinor: -320, bookedOn: "2030-03-06" })];
    expect(await run()).toMatchObject({ inserted: 0, updated: 1 });
    const [row] = await rows();
    expect(row).toMatchObject({ status: "booked", amountMinor: -320, categoryId: cat!.id, notes: "my note", localDate: "2030-03-06" });
  });

  it("links a pending row to its settled row when the provider issues a new id", async () => {
    adapter.txs = [tx({ externalId: "pend_synthetic", status: "pending", amountMinor: -999 })];
    await run();
    adapter.txs = [tx({ externalId: "book_synthetic", status: "booked", amountMinor: -999, occurredAt: new Date("2030-03-07T00:00:00Z") })];
    expect(await run()).toMatchObject({ inserted: 1, settled: 1, dropped: 0 });

    const [pending] = await db.select().from(transactions).where(eq(transactions.externalId, "pend_synthetic"));
    const [booked] = await db.select().from(transactions).where(eq(transactions.externalId, "book_synthetic"));
    expect(pending!.supersededById).toBe(booked!.id);
  });

  it("marks a pending row that disappears with no settled match as reversed", async () => {
    adapter.txs = [tx({ externalId: "pend_synthetic", status: "pending", amountMinor: -4200 })];
    await run();
    adapter.txs = [];
    expect(await run()).toMatchObject({ settled: 0, dropped: 1 });
    const [row] = await rows();
    expect(row!.status).toBe("reversed");
  });

  it("stores pots with a balance a day, and matches moves to them", async () => {
    const pot = (balanceMinor: number): ProviderPot => ({
      accountExternalId: "acc_synthetic_current",
      externalId: "pot_synthetic_1",
      name: "Example Pot",
      balanceMinor,
      goalMinor: 50000,
      currency: "GBP",
      closed: false,
    });
    adapter.pots = [pot(10000)];
    adapter.txs = [
      tx({ externalId: "tx_into_pot", amountMinor: -2500, description: "pot_synthetic_1", raw: { id: "tx_into_pot", metadata: { pot_id: "pot_synthetic_1" } } }),
      tx({ externalId: "tx_other_pot", amountMinor: -100, raw: { id: "tx_other_pot", metadata: { pot_id: "pot_synthetic_unknown" } } }),
      tx({ externalId: "tx_coffee" }),
    ];
    await run();
    adapter.pots = [pot(12500)];
    await run(); // the same day: one balance, the latest
    expect(await db.select().from(potBalances)).toEqual([expect.objectContaining({ day: "2030-03-10", balanceMinor: 12500 })]);

    const pots = new DrizzlePotRepository(db);
    expect(await pots.pots()).toEqual([
      expect.objectContaining({ name: "Example Pot", account: "Current", balanceMinor: 12500, goalMinor: 50000, closed: false, asOf: "2030-03-10" }),
    ]);
    const [stored] = await pots.pots();
    expect(await pots.transfers("2030-01-01")).toEqual([{ potId: stored!.id, localDate: "2030-03-05", amountMinor: -2500 }]);
    expect(await pots.historyFrom()).toBe("2030-03-05");
    const rows = await new DrizzleDashboardRepository(db).rowsBetween("2030-03-01", "2030-03-31");
    expect(rows.filter((r) => r.potId).map((r) => r.amountMinor)).toEqual([-2500]);
  });

  it("keeps syncing when pots can't be read, and says why until they can", async () => {
    adapter.potsFail = new PotsUnavailableError("Example bank needs a permission for pots.");
    adapter.txs = [tx({})];
    expect(await run()).toMatchObject({ status: "succeeded", inserted: 1 });
    expect(await new DrizzlePotRepository(db).unavailable()).toEqual([{ bank: "Monzo", reason: "Example bank needs a permission for pots." }]);
    adapter.potsFail = null;
    await run();
    expect(await new DrizzlePotRepository(db).unavailable()).toEqual([]);
  });

  it("asks for reconnection when the provider says consent is gone", async () => {
    adapter.failWith = new ReauthRequiredError("consent expired");
    expect(await run()).toMatchObject({ status: "needs_reauth" });
    const [c] = await db.select().from(connections).where(eq(connections.id, connectionId));
    expect(c).toMatchObject({ status: "needs_reauth", consecutiveFailures: 1 });
    const [r] = await db.select().from(syncRuns);
    expect(r!.status).toBe("failed");
  });

  it("records failures without the provider's message, which could contain request details", async () => {
    adapter.failWith = new TypeError("GET /accounts?access_token=fake-access-token-1 failed");
    const result = await run();
    expect(result).toMatchObject({ status: "failed", error: "Sync failed (TypeError)." });
    const [c] = await db.select().from(connections).where(eq(connections.id, connectionId));
    expect(c!.lastError).toBe("Sync failed (TypeError).");
    expect(JSON.stringify(await db.select().from(syncRuns))).not.toContain("fake-access-token");
  });

  it("refreshes a token that is about to expire and stores the new one encrypted", async () => {
    const [c] = await db.select().from(connections).where(eq(connections.id, connectionId));
    await store.replace(c!.secretRef!, { accessToken: "fake-access-token-1", refreshToken: "fake-refresh", expiresAt: new Date("2030-03-10T00:01:00Z") });
    await run();
    expect(adapter.refreshed).toBe(1);
    expect(adapter.seenTokens).toEqual(["fake-access-token-2"]);
    expect((await store.read(c!.secretRef!))!.accessToken).toBe("fake-access-token-2");
  });

  it("keeps two look-alike rows without ids, and stays stable on the next sync", async () => {
    adapter.txs = [tx({ externalId: undefined }), tx({ externalId: undefined })];
    expect(await run()).toMatchObject({ inserted: 2 });
    expect(await run()).toMatchObject({ inserted: 0, updated: 0 });
    const current = await db.select().from(transactions).where(and(eq(transactions.amountMinor, -320)));
    expect(current).toHaveLength(2);
  });
});
