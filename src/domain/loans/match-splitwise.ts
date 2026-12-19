import { balanceChange, type LoanEntry } from "./entry";

/** How many days apart a payment and its Splitwise entry can be. */
export const MATCH_DAYS = 3;

export interface MatchedEntry extends LoanEntry {
  /** Set when the same money is also on Splitwise: what it is called there. */
  splitwise: { note: string | null } | null;
}

const day = (d: string) => Date.parse(`${d}T00:00:00Z`) / 86_400_000;

/**
 * Counts money once when one person's entries have it both as a payment and on Splitwise: the same amount
 * the same way, in the same currency, within a few days. The payment stays, marked as matched, and the
 * Splitwise entry goes. Besides settle-ups this covers expenses one of you owes in full, which is how a
 * loan is written down there. Closest dates pair first, and each entry pairs once.
 */
export function matchSplitwise(entries: readonly LoanEntry[]): MatchedEntry[] {
  const payments = entries.filter((e) => e.source === "bank" || e.source === "remittance");
  const pairs = entries
    .filter((e) => e.source === "splitwise" && e.mayBePayment)
    .flatMap((shared) =>
      payments
        .filter((p) => p.currency === shared.currency && balanceChange(p) === balanceChange(shared))
        .map((payment) => ({ payment, shared, days: Math.abs(day(payment.date) - day(shared.date)) })),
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
      return { ...e, type: e.source === "bank" ? shared.type : e.type, splitwise: { note: shared.note } };
    });
}
