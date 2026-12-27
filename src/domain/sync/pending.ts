import type { StoredPending, SyncTransaction } from "./model";

/**
 * How far apart a card authorisation and its settled row can be for the two to be linked. A hold that settles
 * later under a new id is marked released instead: either way it stops counting and the settled row counts once.
 */
export const SETTLEMENT_WINDOW_DAYS = 7;

export interface PendingOutcome {
  /** Pending rows replaced by a settled row with a different id (common with Open Banking). */
  settled: { pendingId: string; bookedExternalId: string }[];
  /** Pending rows that vanished with no settled match: the authorisation was released. */
  dropped: string[];
}

/**
 * Decides what happened to pending rows that the provider no longer returns.
 * Monzo and Starling keep one id from pending to booked, so their rows never get here; Open Banking
 * providers often issue a new id on settlement, so we pair the old pending row with a new booked row
 * of the same amount within a few days. Each booked row settles at most one pending row.
 */
export function reconcilePending(stale: StoredPending[], fetched: SyncTransaction[]): PendingOutcome {
  const windowMs = SETTLEMENT_WINDOW_DAYS * 24 * 60 * 60 * 1000;
  const candidates = fetched.filter((t) => t.status === "booked" && t.externalId !== null);
  const used = new Set<string>();
  const outcome: PendingOutcome = { settled: [], dropped: [] };

  for (const p of [...stale].sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime())) {
    const match = candidates
      .filter(
        (b) =>
          !used.has(b.externalId!) &&
          b.amountMinor === p.amountMinor &&
          b.occurredAt.getTime() >= p.occurredAt.getTime() - windowMs &&
          b.occurredAt.getTime() <= p.occurredAt.getTime() + windowMs,
      )
      .sort(
        (a, b) =>
          Math.abs(a.occurredAt.getTime() - p.occurredAt.getTime()) - Math.abs(b.occurredAt.getTime() - p.occurredAt.getTime()),
      )[0];
    if (match) {
      used.add(match.externalId!);
      outcome.settled.push({ pendingId: p.id, bookedExternalId: match.externalId! });
    } else {
      outcome.dropped.push(p.id);
    }
  }
  return outcome;
}
