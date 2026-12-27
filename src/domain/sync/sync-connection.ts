import type { CredentialStore } from "../ports/credential-store";
import {
  type FetchWindow,
  type ProviderAccount,
  type ProviderAdapter,
  type ProviderCredentials,
  PotsUnavailableError,
  RateLimitedError,
  ReauthRequiredError,
} from "../ports/provider-adapter";
import type { StoredPending, SyncResult, SyncTrigger } from "./model";
import { normaliseTransactions, toLocalDate } from "./normalise";
import { reconcilePending } from "./pending";
import type { SyncRepository } from "./repository";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Each sync re-reads this many days before the last success, so late-settling rows are caught. */
export const OVERLAP_DAYS = 7;
/** With something still pending, a sync reaches back to it, but never further than this (Monzo serves no more). */
export const PENDING_REACH_DAYS = 89;
/** First sync of a new connection: how far back to ask for (providers may return less). */
export const INITIAL_DAYS = 365;
/** Refresh short-lived tokens this long before they expire. */
const REFRESH_MARGIN_MS = 5 * 60 * 1000;

export interface SyncDeps {
  repo: SyncRepository;
  credentials: CredentialStore;
  adapter: ProviderAdapter;
  now?: () => Date;
}

export function fetchWindow(lastSuccessAt: Date | null, now: Date): FetchWindow {
  const since = lastSuccessAt
    ? new Date(lastSuccessAt.getTime() - OVERLAP_DAYS * DAY_MS)
    : new Date(now.getTime() - INITIAL_DAYS * DAY_MS);
  return { since, until: now };
}

/** The same window, starting a day before the account's oldest pending row when that is earlier. */
export function reachBackTo(window: FetchWindow, pending: readonly Pick<StoredPending, "occurredAt">[]): FetchWindow {
  const oldest = Math.min(...pending.map((p) => p.occurredAt.getTime() - DAY_MS));
  return oldest < window.since.getTime() ? { ...window, since: new Date(oldest) } : window;
}

/**
 * Pulls accounts, balances and transactions for one connection and stores them.
 * Safe to run any number of times: rows are keyed by the provider's ids, and overlapping windows
 * only update what changed. Tokens are decrypted for this call only and never logged.
 */
export async function syncConnection(deps: SyncDeps, connectionId: string, trigger: SyncTrigger): Promise<SyncResult> {
  const now = (deps.now ?? (() => new Date()))();
  const connection = await deps.repo.getConnection(connectionId);
  if (!connection) throw new Error("Unknown connection.");
  if (connection.integration !== deps.adapter.integration) throw new Error("Adapter does not match the connection.");

  const result: SyncResult = { status: "succeeded", accounts: 0, fetched: 0, inserted: 0, updated: 0, settled: 0, dropped: 0 };
  const runId = await deps.repo.startRun(connectionId, trigger);

  try {
    if (!connection.secretRef) throw new ReauthRequiredError("No stored credentials.");
    let creds = await deps.credentials.read(connection.secretRef);
    if (!creds) throw new ReauthRequiredError("Stored credentials are missing.");
    creds = await refreshIfNeeded(deps, connection.secretRef, creds, now);

    const providerAccounts = await deps.adapter.listAccounts(creds);
    const accountIds = await deps.repo.upsertAccounts(connectionId, providerAccounts);
    result.accounts = providerAccounts.length;

    const balances = await deps.adapter.fetchBalances(creds, [...accountIds.keys()]);
    await deps.repo.saveBalances(
      connection.integration,
      balances.flatMap((b) => {
        const accountId = accountIds.get(b.accountExternalId);
        return accountId ? [{ accountId, balance: b }] : [];
      }),
    );

    await syncPots(deps, connectionId, creds, providerAccounts, accountIds, now);

    const usual = fetchWindow(connection.lastSuccessAt, now);
    const pendingFrom = new Date(Math.min(usual.since.getTime(), now.getTime() - PENDING_REACH_DAYS * DAY_MS));
    for (const [externalAccountId, accountId] of accountIds) {
      try {
        const pending = await deps.repo.pendingSince(accountId, pendingFrom);
        const { transactions, completeFrom } = await deps.adapter.fetchTransactions(creds, externalAccountId, reachBackTo(usual, pending));
        const rows = normaliseTransactions(transactions);
        result.fetched += rows.length;
        const saved = await deps.repo.upsertTransactions(accountId, runId, rows);
        result.inserted += saved.inserted;
        result.updated += saved.updated;

        const seen = new Set(saved.externalIds.values());
        // Missing only means settled or released where the provider's answer is complete.
        const stale = pending.filter((p) => !seen.has(p.externalId) && completeFrom !== null && p.occurredAt >= completeFrom);
        const withIds = rows.map((r) => ({ ...r, externalId: saved.externalIds.get(r) ?? r.externalId }));
        const outcome = reconcilePending(stale, withIds);
        for (const s of outcome.settled) await deps.repo.markSettled(accountId, s.pendingId, s.bookedExternalId);
        await deps.repo.markDropped(outcome.dropped);
        result.settled += outcome.settled.length;
        result.dropped += outcome.dropped.length;
      } catch (e) {
        if (!(e instanceof RateLimitedError)) throw e;
        // Keep what the other accounts gave us; try this one again next time.
        result.status = "partial";
        result.error = "The provider asked us to slow down. The rest will sync next time.";
      }
    }

    await deps.repo.recordOutcome(connectionId, { at: now, succeeded: result.status === "succeeded", status: "active" });
  } catch (e) {
    if (e instanceof ReauthRequiredError) {
      result.status = "needs_reauth";
      result.error = "This connection needs to be reconnected.";
      await deps.repo.recordOutcome(connectionId, { at: now, succeeded: false, status: "needs_reauth", error: result.error });
    } else {
      result.status = "failed";
      // Only the error type is kept: provider messages can echo request details.
      result.error = `Sync failed (${e instanceof Error ? e.name : "unknown error"}).`;
      await deps.repo.recordOutcome(connectionId, { at: now, succeeded: false, error: result.error });
    }
  }

  await deps.repo.finishRun(runId, result);
  return result;
}

/** Said when pots couldn't be read for a reason we can't explain. Never the provider's own message. */
const POTS_NOT_READ = "Pots couldn't be read on the last sync, so their balances may be out of date.";

/**
 * Pots and spaces in current accounts, where the provider has them. Nothing that goes wrong here stops the sync:
 * the reason is kept on the connection to show on the Savings page until they can be read, and the pots last
 * read stay as they were. A dead token shows itself when the transactions are read. Accounts are read one at a
 * time, so one failing doesn't lose another's.
 */
async function syncPots(
  deps: SyncDeps,
  connectionId: string,
  creds: ProviderCredentials,
  providerAccounts: readonly ProviderAccount[],
  accountIds: Map<string, string>,
  now: Date,
): Promise<void> {
  if (!deps.adapter.fetchPots) return;
  let problem: string | null = null;
  for (const { externalId } of providerAccounts.filter((a) => a.type === "current")) {
    const accountId = accountIds.get(externalId);
    if (!accountId) continue;
    try {
      const pots = await deps.adapter.fetchPots(creds, [externalId]);
      await deps.repo.savePots(pots.map((pot) => ({ accountId, pot })), toLocalDate(now));
    } catch (e) {
      problem = e instanceof PotsUnavailableError ? e.message : (problem ?? POTS_NOT_READ);
    }
  }
  await deps.repo.setPotsError(connectionId, problem);
}

async function refreshIfNeeded(deps: SyncDeps, ref: string, creds: ProviderCredentials, now: Date): Promise<ProviderCredentials> {
  if (!deps.adapter.refresh || !creds.expiresAt) return creds;
  if (creds.expiresAt.getTime() - now.getTime() > REFRESH_MARGIN_MS) return creds;
  const fresh = await deps.adapter.refresh(creds);
  await deps.credentials.replace(ref, fresh);
  return fresh;
}
