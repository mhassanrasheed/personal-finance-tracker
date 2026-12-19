import type { LoanEntry } from "./entry";
import { daysApart, MATCH_DAYS } from "./match-days";

/**
 * A loan sent home leaves two traces: the transfer, which knows who it went to, and the bank payment
 * behind it. Linked ones never get this far. This drops the bank payment of a transfer that isn't linked to
 * one, when it was made to the transfer service, for what was sent with or without the fee, within a few days.
 */
export function dropTransferPayments(entries: readonly LoanEntry[]): LoanEntry[] {
  const payments = entries.filter((e) => e.source === "bank" && e.toTransferService);
  const pairs = entries
    .filter((e) => e.source === "remittance" && e.unlinkedTotalMinor !== undefined)
    .flatMap((transfer) =>
      payments
        .filter((p) => p.currency === transfer.currency && [transfer.amountMinor, transfer.unlinkedTotalMinor].includes(p.amountMinor))
        .map((payment) => ({ payment, transfer, days: daysApart(payment.date, transfer.date) })),
    )
    .filter((p) => p.days <= MATCH_DAYS)
    .sort((a, b) => a.days - b.days || a.transfer.id.localeCompare(b.transfer.id) || a.payment.id.localeCompare(b.payment.id));

  const paidFrom = new Map<LoanEntry, LoanEntry>();
  const used = new Set<LoanEntry>();
  for (const { payment, transfer } of pairs) {
    if (paidFrom.has(transfer) || used.has(payment)) continue;
    paidFrom.set(transfer, payment);
    used.add(payment);
  }
  return entries.filter((e) => !used.has(e)).map((e) => ({ ...e, account: paidFrom.get(e)?.account ?? e.account }));
}
