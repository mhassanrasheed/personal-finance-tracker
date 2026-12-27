/**
 * The contract every provider integration implements. Adding a provider = one new adapter.
 *
 * Adapters are pure data fetchers: they never write to the database and never decide
 * categories or transfer links. The sync service owns persistence and idempotency.
 */
import type { AccountType, Integration, TxStatus } from "../model/values";

export type { AccountType, Integration, TxStatus };

/** Decrypted credentials, handed to the adapter only for the duration of one sync. */
export interface ProviderCredentials {
  accessToken: string;
  refreshToken?: string;
  expiresAt?: Date;
  /** Provider-specific extras (e.g. Enable Banking session id). */
  extra?: Record<string, string>;
}

export interface ProviderAccount {
  externalId: string;
  type: AccountType;
  currency: string;
  displayName: string;
  isLiability: boolean;
  sortCode?: string;
  accountNumberLast4?: string;
  cardLast4?: string;
}

export interface ProviderBalance {
  accountExternalId: string;
  asOf: Date;
  currentMinor: number;
  availableMinor?: number;
  creditLimitMinor?: number;
  currency: string;
}

export interface ProviderTransaction {
  accountExternalId: string;
  /** Stable provider id. Omit when the provider has none; the engine then uses a fingerprint. */
  externalId?: string;
  status: TxStatus;
  occurredAt: Date;
  bookedOn?: string; // YYYY-MM-DD
  /** Signed: negative = money out. Minor units. */
  amountMinor: number;
  currency: string;
  originalAmountMinor?: number;
  originalCurrency?: string;
  description: string;
  counterparty?: string;
  merchantName?: string;
  providerCategory?: string;
  /** The shop's country as the provider gives it ("GB", "GBR" or a name). Never the address. */
  merchantCountry?: string;
  /** Hints for the kind classifier, e.g. "card", "faster_payment", "direct_debit", "atm". */
  scheme?: string;
  /** The untouched provider record, stored in raw_transactions. */
  raw: unknown;
}

/** A Monzo pot or Starling space: money set aside inside one of your accounts. */
export interface ProviderPot {
  /** The account it belongs to. */
  accountExternalId: string;
  externalId: string;
  name: string;
  balanceMinor: number;
  /** The target you set, if any. */
  goalMinor?: number;
  currency: string;
  /** Deleted or closed. */
  closed: boolean;
}

/** The provider won't show pots with this token; the rest of the sync is unaffected. Safe to show. */
export class PotsUnavailableError extends Error {
  override name = "PotsUnavailableError";
}

export interface FetchWindow {
  /** Inclusive lower bound. Adapters re-fetch an overlap window; dedup makes that safe. */
  since: Date;
  until?: Date;
}

export interface FetchedTransactions {
  transactions: ProviderTransaction[];
  /**
   * The answer holds everything the provider has from this moment on, so a row missing from it is gone.
   * Later than the window's `since` when the provider doesn't serve that far back; null when it can't be sure.
   */
  completeFrom: Date | null;
}

export interface ConsentInfo {
  status: "active" | "expiring" | "expired" | "revoked";
  expiresAt?: Date;
}

/** Thrown when the user must reconnect (expired consent, revoked token). Never retried. */
export class ReauthRequiredError extends Error {
  override name = "ReauthRequiredError";
}

/** Thrown when the provider rate-limits us (e.g. Open Banking 4-per-day unattended limit). */
export class RateLimitedError extends Error {
  override name = "RateLimitedError";
  constructor(
    message: string,
    readonly retryAfter: Date,
  ) {
    super(message);
  }
}

export interface ProviderAdapter {
  readonly integration: Integration;
  listAccounts(creds: ProviderCredentials): Promise<ProviderAccount[]>;
  fetchBalances(creds: ProviderCredentials, accountExternalIds: string[]): Promise<ProviderBalance[]>;
  fetchTransactions(
    creds: ProviderCredentials,
    accountExternalId: string,
    window: FetchWindow,
  ): Promise<FetchedTransactions>;
  consentStatus(creds: ProviderCredentials): Promise<ConsentInfo>;
  /** Optional: pots or spaces in these current accounts (Monzo pots, Starling spaces). */
  fetchPots?(creds: ProviderCredentials, accountExternalIds: string[]): Promise<ProviderPot[]>;
  /** Optional: refresh short-lived tokens (Monzo). Returns new credentials to re-encrypt. */
  refresh?(creds: ProviderCredentials): Promise<ProviderCredentials>;
}

/** File importers (Barclays/Amex CSV fallback, LemFi Excel) produce the same shape. */
export interface FileImporter {
  readonly kind: string; // e.g. "barclays_csv"
  detect(fileName: string, head: string): boolean;
  parse(content: Buffer): Promise<ProviderTransaction[]>;
}
