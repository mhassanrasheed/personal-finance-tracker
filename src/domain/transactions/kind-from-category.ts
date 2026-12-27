import type { TxKind } from "../model/values";

export interface FiledRow {
  amountMinor: number;
  /** The category's own slug, e.g. "loans.lent". */
  categorySlug: string;
  categoryIsSpending: boolean;
}

const inFamily = (slug: string, family: string) => slug === family || slug.startsWith(`${family}.`);

/**
 * What a payment is, going by the category it is filed under, for when the bank's own type says nothing.
 * Totals go by kind, so without this a payment filed as rent would never count as spending.
 *
 * Stays "other" where no kind fits better: loans, investing, and money going the "wrong" way for its category.
 * Those categories keep a row out of spending and income by themselves.
 */
export function kindFromCategory({ amountMinor, categorySlug: slug, categoryIsSpending }: FiledRow): TxKind {
  const out = amountMinor < 0;
  if (categoryIsSpending) return out ? "bank_transfer_out" : "refund";
  if (inFamily(slug, "income")) return out ? "other" : "income";
  if (inFamily(slug, "international-transfers")) return "remittance"; // money in is a transfer that came back
  if (slug === "transfers") return "internal_transfer";
  if (slug === "savings-investments") return "savings_transfer";
  if (slug === "debt-repayments") return "card_repayment";
  return "other";
}
