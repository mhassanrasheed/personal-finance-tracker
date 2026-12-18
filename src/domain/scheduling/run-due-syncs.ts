import type { Integration } from "../model/values";
import type { SyncDeps } from "../sync/sync-connection";
import { syncConnection } from "../sync/sync-connection";
import type { SyncResult } from "../sync/model";
import { type ConnectionSchedule, isDue } from "./policy";

/** Port: reads the connections the scheduler may sync. Implemented in src/data/scheduling. */
export interface ScheduleRepository {
  listSchedules(): Promise<ConnectionSchedule[]>;
  /**
   * Marks the connection as being synced now. False when another process got there first
   * (its last attempt is at or after `notAttemptedSince`).
   */
  claim(connectionId: string, now: Date, notAttemptedSince: Date): Promise<boolean>;
}

export interface DueSyncDeps {
  schedules: ScheduleRepository;
  /** Sync dependencies for an integration, or null when it can't sync (e.g. not configured). */
  syncDepsFor(integration: Integration): SyncDeps | null;
  now?: () => Date;
}

export interface DueSyncReport {
  checked: number;
  results: { connectionId: string; status: SyncResult["status"] }[];
}

/**
 * Syncs every connection that is due, one at a time (banks dislike parallel calls).
 * One connection failing never stops the others; each outcome is recorded by syncConnection.
 */
export async function runDueSyncs(deps: DueSyncDeps): Promise<DueSyncReport> {
  const now = (deps.now ?? (() => new Date()))();
  const all = await deps.schedules.listSchedules();
  const report: DueSyncReport = { checked: all.length, results: [] };
  for (const c of all.filter((s) => isDue(s, now))) {
    const syncDeps = deps.syncDepsFor(c.integration);
    if (!syncDeps) continue;
    // Claim with the attempt time we read: if it moved, someone else is already syncing this bank.
    if (!(await deps.schedules.claim(c.id, now, new Date((c.lastAttemptAt?.getTime() ?? -1) + 1)))) continue;
    try {
      const r = await syncConnection(syncDeps, c.id, "schedule");
      report.results.push({ connectionId: c.id, status: r.status });
    } catch {
      report.results.push({ connectionId: c.id, status: "failed" });
    }
  }
  return report;
}
