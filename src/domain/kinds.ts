import type { txKindEnum } from "@/db/schema";

export type TxKind = (typeof txKindEnum.enumValues)[number];

/** Kinds that count as expenditure in daily/weekly/monthly totals. */
export const SPENDING_KINDS: ReadonlySet<TxKind> = new Set<TxKind>([
  "card_purchase",
  "direct_debit",
  "standing_order",
  "bank_transfer_out",
  "cash_withdrawal",
  "fee",
  "interest_charged",
]);

/** Refunds reduce spending in the category of the original purchase. */
export const SPENDING_OFFSET_KINDS: ReadonlySet<TxKind> = new Set<TxKind>(["refund"]);

/** Money moving between your own pockets: never spending, never income. */
export const NEUTRAL_KINDS: ReadonlySet<TxKind> = new Set<TxKind>([
  "internal_transfer",
  "savings_transfer",
  "card_repayment",
  "flex_repayment",
  "adjustment",
]);

/** Shown in its own section of the dashboard. */
export const REMITTANCE_KINDS: ReadonlySet<TxKind> = new Set<TxKind>(["remittance"]);

export const INCOME_KINDS: ReadonlySet<TxKind> = new Set<TxKind>(["income", "interest_earned"]);
