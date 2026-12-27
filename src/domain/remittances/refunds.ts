import type { RemittancePurpose } from "../model/values";
import { FUNDING_DAYS, type Remittance, totalPaidMinor, type WaitingPayment } from "./remittance";

/** Money back from the transfer service into one of your accounts, as your bank shows it. */
export interface RemittanceRefund {
  transactionId: string;
  /** The day it arrived, "YYYY-MM-DD". It comes off what you sent in that period. */
  localDate: string;
  /** Positive. */
  amountMinor: number;
  /** From its category. */
  purpose: RemittancePurpose;
}

export interface RefundTie {
  refundId: string;
  remittanceId: string;
  purpose: RemittancePurpose;
}

/** How long after a transfer was sent its money can come back and still be tied to it. */
export const REFUND_DAYS = 30;

const day = (d: string) => Date.parse(`${d}T00:00:00Z`) / 86_400_000;

/**
 * Finds which transfer each refund returned: the only one of exactly that amount sent in the weeks before it,
 * when no other refund fits that transfer. Payments with no transfer recorded could be the returned one too, so
 * they count as rivals. Part of an amount is never tied. Looks at transfers already marked returned as well, so
 * running it again gives the same answer.
 */
export function matchRefunds(sends: readonly Remittance[], refunds: readonly RemittanceRefund[], waiting: readonly WaitingPayment[]): RefundTie[] {
  // A payment close to a transfer still missing its payment is that same transfer, not a second one.
  const strangers = waiting.filter(
    (w) => !sends.some((s) => s.fundingTransactionId === null && totalPaidMinor(s) === w.paidMinor && Math.abs(day(s.sentOn) - day(w.localDate)) <= FUNDING_DAYS),
  );
  const fits = (sentOn: string, paidMinor: number, r: RemittanceRefund) => {
    const gap = day(r.localDate) - day(sentOn);
    return paidMinor === r.amountMinor && gap >= 0 && gap <= REFUND_DAYS;
  };
  return refunds.flatMap((r) => {
    const hits = sends.filter((s) => fits(s.sentOn, totalPaidMinor(s), r));
    const [s] = hits;
    if (!s || hits.length > 1 || strangers.some((w) => fits(w.localDate, w.paidMinor, r))) return [];
    if (refunds.some((other) => other !== r && fits(s.sentOn, totalPaidMinor(s), other))) return [];
    return [{ refundId: r.transactionId, remittanceId: s.id, purpose: s.purpose }];
  });
}

/**
 * The refunds with the purpose of the transfer each one returned, for totals by purpose. One that isn't tied
 * keeps the purpose its category gives.
 */
export function withTransferPurposes(sends: readonly Remittance[], refunds: readonly RemittanceRefund[], waiting: readonly WaitingPayment[]): RemittanceRefund[] {
  const purposes = new Map(matchRefunds(sends, refunds, waiting).map((t) => [t.refundId, t.purpose]));
  return refunds.map((r) => ({ ...r, purpose: purposes.get(r.transactionId) ?? r.purpose }));
}

/** Port: part of the remittance storage. Implemented in src/data/remittances. */
export interface RefundRepository {
  list(): Promise<Remittance[]>;
  /** Money back from the transfer service (not reversed or replaced), newest first. */
  refunds(): Promise<RemittanceRefund[]>;
  waitingPayments(): Promise<WaitingPayment[]>;
  /**
   * Marks exactly these transfers as returned (any others marked before go back to completed), and files each
   * refund where its transfer's bank payment is filed (by purpose when it has none), so the two cancel out in the
   * same figure. Never changes a category you chose.
   */
  saveRefundTies(ties: readonly RefundTie[]): Promise<void>;
}

/**
 * Ties refunds to the transfers they returned. Totals never look at the mark, only at the money that came back,
 * so nothing is taken off twice; the mark says a loan wasn't lent and the rupees never arrived. Safe to run any
 * number of times.
 */
export async function tieRefunds(repo: RefundRepository): Promise<void> {
  const [sends, refunds, waiting] = await Promise.all([repo.list(), repo.refunds(), repo.waitingPayments()]);
  if (refunds.length === 0 && !sends.some((s) => s.refunded)) return;
  await repo.saveRefundTies(matchRefunds(sends, refunds, waiting));
}
