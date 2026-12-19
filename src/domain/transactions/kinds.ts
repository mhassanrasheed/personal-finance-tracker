import type { TxKind } from "../model/values";

export type { TxKind };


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

/** Short labels shown in lists. */
export const KIND_LABELS: Record<TxKind, string> = {
  card_purchase: "Card purchase",
  direct_debit: "Direct debit",
  standing_order: "Standing order",
  bank_transfer_out: "Payment",
  cash_withdrawal: "Cash",
  fee: "Fee",
  interest_charged: "Interest charged",
  income: "Income",
  interest_earned: "Interest",
  refund: "Refund",
  internal_transfer: "Between your accounts",
  savings_transfer: "Savings",
  card_repayment: "Card repayment",
  flex_repayment: "Flex repayment",
  remittance: "Remittance",
  adjustment: "Adjustment",
  other: "Unsorted",
};

/** Groups for the Transactions "Type" filter. */
export const KIND_GROUPS = {
  spending: { label: "Spending", kinds: [...SPENDING_KINDS, ...SPENDING_OFFSET_KINDS] },
  income: { label: "Income", kinds: [...INCOME_KINDS] },
  moving: { label: "Transfers and repayments", kinds: [...NEUTRAL_KINDS] },
  remittance: { label: "Remittances", kinds: [...REMITTANCE_KINDS] },
  other: { label: "Unsorted", kinds: ["other"] as TxKind[] },
} as const satisfies Record<string, { label: string; kinds: TxKind[] }>;
export type KindGroup = keyof typeof KIND_GROUPS;
export const isKindGroup = (v: unknown): v is KindGroup => typeof v === "string" && Object.hasOwn(KIND_GROUPS, v);
