import type { ConnectionStatus, Integration } from "../model/values";

const HOUR_MS = 60 * 60 * 1000;

/**
 * How often each live integration is synced in the background.
 * Open Banking banks allow about 4 unattended refreshes a day, so Enable Banking stays at 6 hours.
 */
export const SYNC_INTERVAL_MS: Partial<Record<Integration, number>> = {
  monzo_api: 4 * HOUR_MS,
  starling_pat: 4 * HOUR_MS,
  enable_banking: 6 * HOUR_MS,
};

/** After failures the wait doubles each time, up to this cap. */
export const MAX_BACKOFF_MS = 24 * HOUR_MS;

/** What the scheduler needs to know about a connection. */
export interface ConnectionSchedule {
  id: string;
  integration: Integration;
  status: ConnectionStatus;
  lastSuccessAt: Date | null;
  lastAttemptAt: Date | null;
  consecutiveFailures: number;
}

/**
 * When the connection should next sync in the background, or null when it never should:
 * manual/CSV connections, ones that need reconnecting, and ones that have never synced
 * (their first sync belongs to the connect flow, e.g. Monzo waits for in-app approval).
 */
export function nextSyncAt(c: ConnectionSchedule): Date | null {
  const interval = SYNC_INTERVAL_MS[c.integration];
  if (!interval || c.status !== "active" || !c.lastSuccessAt) return null;
  if (c.consecutiveFailures > 0 && c.lastAttemptAt) {
    const wait = Math.min(interval * 2 ** (c.consecutiveFailures - 1), MAX_BACKOFF_MS);
    return new Date(c.lastAttemptAt.getTime() + wait);
  }
  const last = Math.max(c.lastSuccessAt.getTime(), c.lastAttemptAt?.getTime() ?? 0);
  return new Date(last + interval);
}

export function isDue(c: ConnectionSchedule, now: Date): boolean {
  const next = nextSyncAt(c);
  return next !== null && next.getTime() <= now.getTime();
}
