import type { ConnectionStatus, Integration } from "../model/values";
import type { ProviderAccount, ProviderBalance, ProviderPot } from "../ports/provider-adapter";
import type { ConnectionForSync, StoredPending, SyncResult, SyncTransaction, SyncTrigger } from "./model";

/** Port: storage used by the sync engine. Implemented in src/data/sync. */
export interface SyncRepository {
  getConnection(connectionId: string): Promise<ConnectionForSync | null>;
  startRun(connectionId: string, trigger: SyncTrigger): Promise<string>;
  finishRun(runId: string, result: SyncResult): Promise<void>;
  /** Records the outcome on the connection: last success/attempt, failure count, status, error. */
  recordOutcome(
    connectionId: string,
    outcome: { at: Date; succeeded: boolean; status?: ConnectionStatus; error?: string },
  ): Promise<void>;

  /** Creates missing accounts and refreshes names and masked identifiers. Returns external id -> account id. */
  upsertAccounts(connectionId: string, accounts: ProviderAccount[]): Promise<Map<string, string>>;
  saveBalances(source: Integration, balances: { accountId: string; balance: ProviderBalance }[]): Promise<void>;
  /** Creates or updates pots and records each one's balance for `day` (a UK day). */
  savePots(pots: { accountId: string; pot: ProviderPot }[], day: string): Promise<void>;
  /** Why pots couldn't be read on this sync, or null when they could. */
  setPotsError(connectionId: string, error: string | null): Promise<void>;

  /**
   * Inserts new rows and updates changed ones (status, amount, dates, description), keyed by
   * (account, external id). Never touches category, kind, notes or review state.
   */
  upsertTransactions(
    accountId: string,
    runId: string,
    rows: SyncTransaction[],
  ): Promise<{ inserted: number; updated: number; externalIds: Map<SyncTransaction, string> }>;
  /** Pending rows of the account that happened at or after `since`. */
  pendingSince(accountId: string, since: Date): Promise<StoredPending[]>;
  /** Marks a pending row as settled by the stored row with that external id (keeps the old row as history). */
  markSettled(accountId: string, pendingId: string, bookedExternalId: string): Promise<void>;
  markDropped(pendingIds: string[]): Promise<void>;
}
