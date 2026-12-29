import type { LoanType } from "../model/values";

export type LoanSource = "bank" | "remittance" | "manual" | "splitwise";

/** One loan payment: from a bank account, a transfer home, Splitwise, or added by hand. */
export interface LoanEntry {
  /** Unique within its source. */
  id: string;
  source: LoanSource;
  /** "YYYY-MM-DD" (UK day). */
  date: string;
  type: LoanType;
  /** Always positive; `type` says which way it went. */
  amountMinor: number;
  /** ISO 4217. Each currency has its own balance; nothing is converted. */
  currency: string;
  /** The other person's name as the bank, the transfer or you gave it; null when there is none. */
  name: string | null;
  /** Set on entries added by hand, which belong to a person rather than a name. */
  personId: string | null;
  account: string | null;
  note: string | null;
  /** On Splitwise entries: all of it went between the two of you, so it may also be one of your bank payments. */
  mayBePayment?: boolean;
  /** On bank payments: it went to a transfer service such as LemFi, not straight to a person. */
  toTransferService?: boolean;
  /** On transfers: the currency they received, and how much when it is known. */
  received?: { currency: string; amountMinor: number | null };
  /** On transfers not linked to a bank payment: what left your account, fee included. */
  unlinkedTotalMinor?: number;
  /** On transfers with a fee: what you paid with it. Splitwise may have the loan written down as that. */
  paidMinor?: number;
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

/** What a Splitwise entry was. Above zero, it raised what they owe you. */
export function splitwiseType(amountMinor: number, isPayment: boolean): LoanType {
  if (isPayment) return amountMinor > 0 ? "repaying" : "paid_back";
  return amountMinor > 0 ? "lent" : "borrowed";
}
