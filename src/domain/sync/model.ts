import type { ConnectionStatus, Integration, TxStatus } from "../model/values";

/** A provider transaction, cleaned up and ready to store. */
export interface SyncTransaction {
  /** The provider's own id, or null when it has none (the data layer then hashes `dedupKey`). */
  externalId: string | null;
  /** Identity for providers without ids: same day, amount and description, numbered in order. */
  dedupKey: string;
  status: TxStatus;
  occurredAt: Date;
  bookedOn: string | null;
  /** UK calendar day ("YYYY-MM-DD") used for daily totals. */
  localDate: string;
  amountMinor: number;
  currency: string;
  originalAmountMinor: number | null;
  originalCurrency: string | null;
  descriptionRaw: string;
  description: string;
  counterparty: string | null;
  providerCategory: string | null;
  /** ISO alpha-2, or null when unknown. */
  merchantCountry: string | null;
  raw: unknown;
}

/** What the sync needs to know about a connection. */
export interface ConnectionForSync {
  id: string;
  integration: Integration;
  status: ConnectionStatus;
  secretRef: string | null;
  lastSuccessAt: Date | null;
}

/** A stored pending transaction that may since have settled or been dropped. */
export interface StoredPending {
  id: string;
  externalId: string;
  amountMinor: number;
  occurredAt: Date;
}

export type SyncTrigger = "schedule" | "manual" | "initial";

export interface SyncResult {
  status: "succeeded" | "partial" | "failed" | "needs_reauth";
  accounts: number;
  fetched: number;
  inserted: number;
  updated: number;
  settled: number;
  dropped: number;
  /** Safe to show: never contains tokens or transaction data. */
  error?: string;
}
