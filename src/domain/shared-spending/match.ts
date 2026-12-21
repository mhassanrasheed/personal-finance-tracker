import type { SharedBill, SharedLink, SharedPayment } from "./bill";

/** How many days apart a bill and the payment for it can be. */
export const MATCH_DAYS = 3;

/** A payment that was a bill you paid for everyone: only your share of it is your spending. */
export interface PaymentShare {
  bill: SharedBill;
  payment: SharedPayment;
  /** Your share, in the payment's currency. */
  shareMinor: number;
  /** You linked them yourself. */
  byHand: boolean;
}

export interface SharedSpending {
  /** By transaction id. */
  payments: Map<string, PaymentShare>;
  /** Bills someone else paid, in pounds: your share is spending of its own. */
  othersPaid: SharedBill[];
  /** The same in other currencies. Not in pound totals, as converting them would be a guess. */
  notInPounds: SharedBill[];
  /** Bills you paid for, with no payment found. They count as nothing until you link one. */
  unmatched: SharedBill[];
  /** Bills before this day, from before your bank history, are left out of `othersPaid`, `notInPounds` and `unmatched`. */
  countFrom: string | null;
}

export interface SharedSpendingInput {
  bills: readonly SharedBill[];
  payments: readonly SharedPayment[];
  links: readonly SharedLink[];
  /** The first day you have bank data for. */
  countFrom: string | null;
}

const day = (d: string) => Date.parse(`${d}T00:00:00Z`) / 86_400_000;
const daysApart = (a: string, b: string) => Math.abs(day(a) - day(b));

/** What a payment was, in the bill's currency, or null when they are in different ones. */
function inBillCurrency(p: SharedPayment, bill: SharedBill): number | null {
  if (p.currency === bill.currency) return p.amountMinor;
  return p.originalCurrency === bill.currency ? p.originalAmountMinor : null;
}

/**
 * Your share of a payment for a bill: the payment scaled by your share over what you paid. In the payment's
 * currency, so a bill in rupees paid by card counts in the pounds it really cost. It can be more than the
 * payment when someone else paid part of your share: what you owe them for it is a loan.
 */
export function shareOf(p: SharedPayment, bill: SharedBill): number {
  if (bill.paidMinor <= 0) return 0;
  return Math.round((p.amountMinor * bill.owedMinor) / bill.paidMinor);
}

/**
 * Pairs bills you paid with the payments that paid them: the same amount as you paid, in the bill's currency,
 * within a few days. Closest dates pair first, and each pairs once. Links you made come first and are never
 * undone; a payment you said is no bill stays whole.
 */
export function findSharedSpending({ bills, payments, links, countFrom }: SharedSpendingInput): SharedSpending {
  const counted = bills.filter((b) => countFrom !== null && b.date >= countFrom);
  const result = new Map<string, PaymentShare>();
  const usedBills = new Set<number>();
  const decided = new Set(links.map((l) => l.transactionId));

  const byId = new Map(bills.map((b) => [b.id, b]));
  const paymentById = new Map(payments.map((p) => [p.id, p]));
  for (const { transactionId, expenseId } of links) {
    const bill = expenseId === null ? undefined : byId.get(expenseId);
    const payment = paymentById.get(transactionId);
    if (!bill || !payment) continue;
    result.set(payment.id, { bill, payment, shareMinor: shareOf(payment, bill), byHand: true });
    usedBills.add(bill.id);
  }

  // A bill you paid counts only through its payment, so it can be matched whatever its date.
  const pairs = bills
    .filter((b) => b.paidMinor > 0 && !usedBills.has(b.id))
    .flatMap((bill) =>
      payments
        .filter((p) => !decided.has(p.id) && inBillCurrency(p, bill) === bill.paidMinor)
        .map((payment) => ({ bill, payment, days: daysApart(payment.date, bill.date) })),
    )
    .filter((p) => p.days <= MATCH_DAYS)
    .sort((a, b) => a.days - b.days || a.bill.id - b.bill.id || a.payment.id.localeCompare(b.payment.id));
  for (const { bill, payment } of pairs) {
    if (result.has(payment.id) || usedBills.has(bill.id)) continue;
    result.set(payment.id, { bill, payment, shareMinor: shareOf(payment, bill), byHand: false });
    usedBills.add(bill.id);
  }

  const othersPaid = counted.filter((b) => b.paidMinor === 0 && b.owedMinor > 0);
  return {
    payments: result,
    othersPaid: othersPaid.filter((b) => b.currency === "GBP"),
    notInPounds: othersPaid.filter((b) => b.currency !== "GBP"),
    unmatched: counted.filter((b) => b.paidMinor > 0 && !usedBills.has(b.id)),
    countFrom,
  };
}

/** Payments near a bill that could be the one that paid it, closest first: for linking by hand. */
export function candidatesFor(bill: SharedBill, payments: readonly SharedPayment[], taken: ReadonlySet<string>, days = 7): SharedPayment[] {
  return payments
    .filter((p) => !taken.has(p.id) && daysApart(p.date, bill.date) <= days)
    .sort((a, b) => {
      const exact = (p: SharedPayment) => (inBillCurrency(p, bill) === bill.paidMinor ? 0 : 1);
      return exact(a) - exact(b) || daysApart(a.date, bill.date) - daysApart(b.date, bill.date) || a.id.localeCompare(b.id);
    });
}
