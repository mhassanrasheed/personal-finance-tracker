import type { CredentialStore } from "../ports/credential-store";
import {
  type FetchWindow,
  type ProviderAdapter,
  type ProviderCredentials,
  PotsUnavailableError,
  RateLimitedError,
  ReauthRequiredError,
} from "../ports/provider-adapter";
import type { SyncResult, SyncTrigger } from "./model";
import { normaliseTransactions, toLocalDate } from "./normalise";
import { reconcilePending } from "./pending";
import type { SyncRepository } from "./repository";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Each sync re-reads this many days before the last success, so late-settling rows are caught. */
export const OVERLAP_DAYS = 7;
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

    await syncPots(deps, connectionId, creds, accountIds, now);

    const window = fetchWindow(connection.lastSuccessAt, now);
    for (const [externalAccountId, accountId] of accountIds) {
      try {
        const rows = normaliseTransactions(await deps.adapter.fetchTransactions(creds, externalAccountId, window));
        result.fetched += rows.length;
        const saved = await deps.repo.upsertTransactions(accountId, runId, rows);
        result.inserted += saved.inserted;
        result.updated += saved.updated;

        const seen = new Set(saved.externalIds.values());
        const stale = (await deps.repo.pendingSince(accountId, window.since)).filter((p) => !seen.has(p.externalId));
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

/**
 * Pots and spaces, where the provider has them. A token that may not see them doesn't stop the sync: the reason
 * is kept on the connection to show on the Savings page, and is cleared once they can be read.
 */
async function syncPots(deps: SyncDeps, connectionId: string, creds: ProviderCredentials, accountIds: Map<string, string>, now: Date): Promise<void> {
  if (!deps.adapter.fetchPots) return;
  try {
    const pots = await deps.adapter.fetchPots(creds, [...accountIds.keys()]);
    await deps.repo.savePots(
      pots.flatMap((pot) => {
        const accountId = accountIds.get(pot.accountExternalId);
        return accountId ? [{ accountId, pot }] : [];
      }),
      toLocalDate(now),
    );
    await deps.repo.setPotsError(connectionId, null);
  } catch (e) {
    if (!(e instanceof PotsUnavailableError)) throw e;
    await deps.repo.setPotsError(connectionId, e.message);
  }
}

async function refreshIfNeeded(deps: SyncDeps, ref: string, creds: ProviderCredentials, now: Date): Promise<ProviderCredentials> {
  if (!deps.adapter.refresh || !creds.expiresAt) return creds;
  if (creds.expiresAt.getTime() - now.getTime() > REFRESH_MARGIN_MS) return creds;
  const fresh = await deps.adapter.refresh(creds);
  await deps.credentials.replace(ref, fresh);
  return fresh;
}
