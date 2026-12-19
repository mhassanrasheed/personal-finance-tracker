import type { LoanType } from "../model/values";

export type LoanSource = "bank" | "remittance" | "manual";

/** One loan payment: from a bank account, a transfer home, or added by hand. */
export interface LoanEntry {
  /** Unique within its source. */
  id: string;
  source: LoanSource;
  /** "YYYY-MM-DD" (UK day). */
  date: string;
  type: LoanType;
  /** Always positive; `type` says which way it went. */
  amountMinor: number;
  /** The other person's name as the bank, the transfer or you gave it; null when there is none. */
  name: string | null;
  /** Set on entries added by hand, which belong to a person rather than a name. */
  personId: string | null;
  account: string | null;
  note: string | null;
}

/** The category loans live under, and its children. */
export const LOAN_CATEGORY = "loans";
const BORROWING = new Set(["loans.borrowed", "loans.repaying"]);

/**
 * What a bank payment filed under Loans was. The category says whose loan it is; which way the money
 * went says whether it was given or paid back, because one rule often files everything to and from a
 * person under the same category.
 */
export function bankLoanType(categorySlug: string, amountMinor: number): LoanType {
  if (BORROWING.has(categorySlug)) return amountMinor > 0 ? "borrowed" : "repaying";
  return amountMinor > 0 ? "paid_back" : "lent";
}

/** Money that left you: it raises what they owe you, or lowers what you owe them. */
export const isMoneyOut = (type: LoanType) => type === "lent" || type === "repaying";

/** How an entry changes the balance, where above zero means they owe you. */
export const balanceChange = (e: Pick<LoanEntry, "type" | "amountMinor">) => (isMoneyOut(e.type) ? e.amountMinor : -e.amountMinor);
