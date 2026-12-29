import { balanceChange, type LoanEntry } from "./entry";
import { daysApart, MATCH_DAYS } from "./match-days";

export interface MatchedEntry extends LoanEntry {
  /** Set when the same money is also on Splitwise: what it is called there. */
  splitwise: { note: string | null } | null;
  /** What you sent, when Splitwise has the loan in the currency they received and that is what counts. */
  sent?: { amountMinor: number; currency: string };
}

/** How far a rupee amount typed into Splitwise can be from what the transfer delivered. */
const RECEIVED_TOLERANCE = 0.01;
/** Rupees per pound that a transfer could have been made at, for when what it delivered isn't recorded. */
const PLAUSIBLE_RATE = { from: "GBP", to: "PKR", min: 250, max: 500 };

/** Whether a transfer could have delivered this amount of the other currency. */
function couldHaveDelivered(transfer: LoanEntry, shared: LoanEntry): boolean {
  if (transfer.received?.currency !== shared.currency) return false;
  const received = transfer.received.amountMinor;
  if (received !== null) return Math.abs(shared.amountMinor - received) <= received * RECEIVED_TOLERANCE;
  const rate = shared.amountMinor / transfer.amountMinor;
  return transfer.currency === PLAUSIBLE_RATE.from && shared.currency === PLAUSIBLE_RATE.to && rate >= PLAUSIBLE_RATE.min && rate <= PLAUSIBLE_RATE.max;
}

function sameMoney(payment: LoanEntry, shared: LoanEntry): boolean {
  if (Math.sign(balanceChange(payment)) !== Math.sign(balanceChange(shared))) return false;
  return payment.currency === shared.currency ? shared.amountMinor === payment.amountMinor || shared.amountMinor === payment.paidMinor : couldHaveDelivered(payment, shared);
}

/**
 * Counts money once when one person's entries have it both as a payment and on Splitwise: the same amount
 * the same way, in the same currency, within a few days. The payment stays, marked as matched, and the
 * Splitwise entry goes. Besides settle-ups this covers expenses one of you owes in full, which is how a
 * loan is written down there. Closest dates pair first, and each entry pairs once.
 *
 * A transfer home can be in pounds here and in rupees on Splitwise. Then the rupees count, so that what they
 * pay back in rupees settles it.
 */
export function matchSplitwise(entries: readonly LoanEntry[]): MatchedEntry[] {
  const payments = entries.filter((e) => e.source === "bank" || e.source === "remittance");
  const pairs = entries
    .filter((e) => e.source === "splitwise" && e.mayBePayment)
    .flatMap((shared) =>
      payments
        .filter((p) => sameMoney(p, shared))
        .map((payment) => ({ payment, shared, days: daysApart(payment.date, shared.date) })),
    )
    .filter((p) => p.days <= MATCH_DAYS)
    .sort((a, b) => a.days - b.days || a.shared.date.localeCompare(b.shared.date) || a.shared.id.localeCompare(b.shared.id) || a.payment.id.localeCompare(b.payment.id));

  const partner = new Map<LoanEntry, LoanEntry>();
  const used = new Set<LoanEntry>();
  for (const { payment, shared } of pairs) {
    if (partner.has(payment) || used.has(shared)) continue;
    partner.set(payment, shared);
    used.add(shared);
  }
  return entries
    .filter((e) => !used.has(e))
    .map((e) => {
      const shared = partner.get(e);
      if (!shared) return { ...e, splitwise: null };
      // Splitwise knows whether it was lending or paying back; the bank only knows which way it went.
      const matched = { ...e, type: e.source === "bank" ? shared.type : e.type, splitwise: { note: shared.note } };
      if (e.currency === shared.currency) return matched;
      return { ...matched, amountMinor: shared.amountMinor, currency: shared.currency, sent: { amountMinor: e.amountMinor, currency: e.currency } };
    });
}
