/**
 * The contract every provider integration implements. Adding a provider = one new adapter.
 *
 * Adapters are pure data fetchers: they never write to the database and never decide
 * categories or transfer links. The sync engine (src/sync) owns persistence and idempotency.
 */
import type { accountTypeEnum, integrationEnum, txStatusEnum } from "@/db/schema";

export type Integration = (typeof integrationEnum.enumValues)[number];
export type AccountType = (typeof accountTypeEnum.enumValues)[number];
export type TxStatus = (typeof txStatusEnum.enumValues)[number];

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
  /** Hints for the kind classifier, e.g. "card", "faster_payment", "direct_debit", "atm". */
  scheme?: string;
  /** The untouched provider record, stored in raw_transactions. */
  raw: unknown;
}

export interface FetchWindow {
  /** Inclusive lower bound. Adapters re-fetch an overlap window; dedup makes that safe. */
  since: Date;
  until?: Date;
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
  ): Promise<ProviderTransaction[]>;
  consentStatus(creds: ProviderCredentials): Promise<ConsentInfo>;
  /** Optional: refresh short-lived tokens (Monzo). Returns new credentials to re-encrypt. */
  refresh?(creds: ProviderCredentials): Promise<ProviderCredentials>;
}

/** File importers (Barclays/Amex CSV fallback, LemFi Excel) produce the same shape. */
export interface FileImporter {
  readonly kind: string; // e.g. "barclays_csv"
  detect(fileName: string, head: string): boolean;
  parse(content: Buffer): Promise<ProviderTransaction[]>;
}
