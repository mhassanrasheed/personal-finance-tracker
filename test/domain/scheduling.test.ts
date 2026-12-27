import { describe, expect, it } from "vitest";
import type { ProviderAdapter } from "../../src/domain/ports/provider-adapter";
import { type ConnectionSchedule, isDue, MAX_BACKOFF_MS, nextSyncAt, runDueSyncs, type ScheduleRepository } from "../../src/domain/scheduling";
import type { SyncDeps } from "../../src/domain/sync";

const HOUR = 60 * 60 * 1000;
const t0 = new Date("2030-01-01T00:00:00Z");
const at = (hours: number) => new Date(t0.getTime() + hours * HOUR);

const base: ConnectionSchedule = {
  id: "c1",
  integration: "starling_pat",
  status: "active",
  lastSuccessAt: t0,
  lastAttemptAt: t0,
  consecutiveFailures: 0,
};

describe("nextSyncAt", () => {
  it("is one interval after the last sync", () => {
    expect(nextSyncAt(base)).toEqual(at(4));
    expect(nextSyncAt({ ...base, integration: "enable_banking" })).toEqual(at(6));
  });

  it("never schedules CSV, manual, reconnect-needed, disabled or never-synced connections", () => {
    expect(nextSyncAt({ ...base, integration: "file_import" })).toBeNull();
    expect(nextSyncAt({ ...base, integration: "manual" })).toBeNull();
    expect(nextSyncAt({ ...base, status: "needs_reauth" })).toBeNull();
    expect(nextSyncAt({ ...base, status: "disabled" })).toBeNull();
    expect(nextSyncAt({ ...base, lastSuccessAt: null })).toBeNull();
  });

  it("backs off after failures, doubling up to a day", () => {
    const failing = (n: number) => ({ ...base, lastAttemptAt: at(10), consecutiveFailures: n });
    expect(nextSyncAt(failing(1))).toEqual(at(14));
    expect(nextSyncAt(failing(2))).toEqual(at(18));
    expect(nextSyncAt(failing(3))).toEqual(at(26));
    expect(nextSyncAt(failing(10))).toEqual(new Date(at(10).getTime() + MAX_BACKOFF_MS));
  });

  it("catches up straight away after a long gap (laptop asleep)", () => {
    expect(isDue(base, at(3))).toBe(false);
    expect(isDue(base, at(4))).toBe(true);
    expect(isDue(base, at(72))).toBe(true);
  });
});

function fakeSchedules(list: ConnectionSchedule[], claimable = true) {
  const claimed: string[] = [];
  const repo: ScheduleRepository = {
    listSchedules: async () => list,
    claim: async (id) => {
      if (!claimable) return false;
      claimed.push(id);
      return true;
    },
  };
  return { repo, claimed };
}

/** Sync deps whose repository reports which connections were synced. */
function fakeSyncDeps(synced: string[], failFor?: string): SyncDeps {
  const adapter = {
    integration: "starling_pat",
    listAccounts: async () => [],
    fetchBalances: async () => [],
    fetchTransactions: async () => ({ transactions: [], completeFrom: null }),
  } as unknown as ProviderAdapter;
  return {
    adapter,
    credentials: { read: async () => ({ accessToken: "fake" }), replace: async () => {}, store: async () => "ref", remove: async () => {} } as never,
    repo: {
      getConnection: async (id: string) => {
        if (id === failFor) throw new Error("boom");
        synced.push(id);
        return { id, integration: "starling_pat", status: "active", secretRef: "ref", lastSuccessAt: t0 };
      },
      startRun: async () => "run",
      finishRun: async () => {},
      recordOutcome: async () => {},
      upsertAccounts: async () => new Map(),
      saveBalances: async () => {},
    } as never,
  };
}

describe("runDueSyncs", () => {
  it("syncs only due connections, with the schedule trigger", async () => {
    const synced: string[] = [];
    const { repo, claimed } = fakeSchedules([
      { ...base, id: "due" },
      { ...base, id: "fresh", lastSuccessAt: at(3), lastAttemptAt: at(3) },
      { ...base, id: "reauth", status: "needs_reauth" },
    ]);
    const report = await runDueSyncs({ schedules: repo, syncDepsFor: () => fakeSyncDeps(synced), now: () => at(5) });
    expect(report.checked).toBe(3);
    expect(claimed).toEqual(["due"]);
    expect(synced).toEqual(["due"]);
    expect(report.results).toEqual([{ connectionId: "due", status: "succeeded" }]);
  });

  it("skips connections another process already claimed", async () => {
    const synced: string[] = [];
    const { repo } = fakeSchedules([base], false);
    const report = await runDueSyncs({ schedules: repo, syncDepsFor: () => fakeSyncDeps(synced), now: () => at(5) });
    expect(synced).toEqual([]);
    expect(report.results).toEqual([]);
  });

  it("skips integrations that can't sync, and keeps going when one connection throws", async () => {
    const synced: string[] = [];
    const { repo } = fakeSchedules([
      { ...base, id: "a" },
      { ...base, id: "eb", integration: "enable_banking" },
      { ...base, id: "b" },
    ]);
    const report = await runDueSyncs({
      schedules: repo,
      syncDepsFor: (i) => (i === "enable_banking" ? null : fakeSyncDeps(synced, "a")),
      now: () => at(10),
    });
    expect(synced).toEqual(["b"]);
    expect(report.results).toEqual([
      { connectionId: "a", status: "failed" },
      { connectionId: "b", status: "succeeded" },
    ]);
  });
});
