import type { AccountType } from "../model/values";

/** One transaction read from a bank export, before it is stored. */
export interface StatementTransaction {
  /** Stable id: the bank's own id where the file has one, otherwise "hash:..." (see dedup.ts). */
  externalId: string;
  /** "YYYY-MM-DD", the UK calendar day of the transaction. */
  localDate: string;
  occurredAt: Date;
  /** Signed pence: negative = money out of the account (or onto the card). */
  amountMinor: number;
  currency: string;
  originalAmountMinor?: number;
  originalCurrency?: string;
  descriptionRaw: string;
  description: string;
  counterparty?: string;
  providerCategory?: string;
  /** ISO alpha-2 country of the shop, when the file has one. */
  merchantCountry?: string;
  /** The source row, with personal columns (account numbers, addresses) removed. */
  raw: Record<string, string>;
}

/** Which account a file belongs to. One import account per institution and product. */
export interface StatementAccount {
  institutionId: string;
  /** Tells apart products of one bank that share an export format, e.g. "flex" for Monzo Flex. */
  product?: string;
  type: AccountType;
  displayName: string;
  isLiability: boolean;
}

export interface ParsedStatement {
  /** e.g. "barclays_csv" */
  format: string;
  formatLabel: string;
  account: StatementAccount;
  fileName: string;
  /** sha256 of the file bytes: the same file is never imported twice. */
  fileHash: string;
  transactions: StatementTransaction[];
  /** Rows that could not be read, with the reason (no values from the row are included). */
  skipped: { line: number; reason: string }[];
}

export interface ImportSummary {
  status: "imported" | "already_imported";
  format: string;
  account: string;
  inserted: number;
  duplicates: number;
  /** Rows stored earlier that now have their shop's country. */
  countriesAdded: number;
  skipped: { line: number; reason: string }[];
}
