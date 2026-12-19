/**
 * Closed sets of values used across the app. This is domain vocabulary: the database
 * schema builds its Postgres enums from these lists, never the other way round.
 */

export const INTEGRATIONS = [
  "monzo_api", // Monzo Developer API (personal use)
  "starling_pat", // Starling Personal Access Token
  "enable_banking", // Open Banking aggregator (Barclays, Amex)
  "file_import", // CSV / Excel import (fallback for any provider, LemFi statements)
  "manual", // Manually entered (e.g. LemFi transfer details)
] as const;
export type Integration = (typeof INTEGRATIONS)[number];

export const INSTITUTION_KINDS = ["bank", "card_issuer", "remittance"] as const;
export type InstitutionKind = (typeof INSTITUTION_KINDS)[number];

export const CONNECTION_STATUSES = [
  "active",
  "needs_reauth", // consent expired or revoked: user must reconnect
  "error", // repeated sync failures
  "disabled",
] as const;
export type ConnectionStatus = (typeof CONNECTION_STATUSES)[number];

export const ACCOUNT_TYPES = [
  "current",
  "savings",
  "credit_card",
  "flex", // Monzo Flex (instalment credit)
  "pot", // Monzo pot / Starling space
  "wallet", // e.g. LemFi currency wallet
] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

export const TX_STATUSES = ["pending", "booked", "reversed"] as const;
export type TxStatus = (typeof TX_STATUSES)[number];

/**
 * What a transaction *is*. Drives every analytics query: only SPENDING_KINDS count as expenditure.
 * Assigned by the classifier (src/domain/transactions/kinds.ts), overridable by the user.
 */
export const TX_KINDS = [
  "card_purchase", // debit or credit card purchase (spending)
  "direct_debit", // bills via DD (spending)
  "standing_order", // (spending unless it is an internal transfer)
  "bank_transfer_out", // payment to someone else (spending)
  "cash_withdrawal", // ATM (spending, shown separately)
  "fee", // bank/card fees (spending)
  "interest_charged", // credit interest (spending)
  "income", // salary and other income
  "interest_earned",
  "refund", // reduces spending in the original category
  "internal_transfer", // between own accounts (not spending)
  "savings_transfer", // to/from savings, pots, spaces (not spending)
  "card_repayment", // current account -> credit card (not spending: purchases already counted)
  "flex_repayment", // current account -> Monzo Flex (not spending)
  "remittance", // international transfer, e.g. LemFi (tracked separately)
  "adjustment", // manual balance correction
  "other",
] as const;
export type TxKind = (typeof TX_KINDS)[number];

export const PAYMENT_METHODS = [
  "debit_card",
  "credit_card",
  "flex",
  "cash",
  "bank_transfer",
  "direct_debit",
  "other",
] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const CATEGORY_SOURCES = [
  "user", // set by hand: always wins
  "rule", // matched a category_rule
  "provider", // provider's own category (mapped)
  "ai_review", // imported from an AI review file
  "ai_api", // future: AI categorisation via API
  "default",
] as const;
export type CategorySource = (typeof CATEGORY_SOURCES)[number];

export const RULE_MATCHES = [
  "merchant", // exact merchant_id
  "description_contains",
  "description_regex",
  "counterparty", // sort code / account number / payee name
] as const;
export type RuleMatch = (typeof RULE_MATCHES)[number];

export const LINK_TYPES = [
  "internal_transfer",
  "savings_transfer",
  "card_repayment",
  "flex_repayment",
  "refund_of", // links a refund to the original purchase
  "remittance_funding", // bank debit that funded a LemFi transfer
] as const;
export type LinkType = (typeof LINK_TYPES)[number];

/** What a transfer home was for. "other" also covers transfers not sorted yet. */
/** What a loan payment was: you lent, they paid you back, you borrowed, or you paid them back. */
export const LOAN_TYPES = ["lent", "paid_back", "borrowed", "repaying"] as const;
export type LoanType = (typeof LOAN_TYPES)[number];

export const REMITTANCE_PURPOSES = ["home", "investment", "friends", "loan", "gift", "charity", "other"] as const;
export type RemittancePurpose = (typeof REMITTANCE_PURPOSES)[number];

export const REMITTANCE_STATUSES = [
  "initiated",
  "processing",
  "completed",
  "failed",
  "refunded",
] as const;
export type RemittanceStatus = (typeof REMITTANCE_STATUSES)[number];

export const SYNC_STATUSES = ["running", "succeeded", "partial", "failed"] as const;
export type SyncStatus = (typeof SYNC_STATUSES)[number];

export const CADENCES = ["weekly", "fortnightly", "monthly", "quarterly", "yearly"] as const;
export type Cadence = (typeof CADENCES)[number];

/** What you can say a recurring payment is. "dismissed" means it isn't one. */
export const RECURRING_KINDS = ["subscription", "bill", "dismissed"] as const;
export type RecurringKind = (typeof RECURRING_KINDS)[number];
