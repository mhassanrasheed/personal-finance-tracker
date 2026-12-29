import { parseMoneyToMinor } from "../importing/money";
import { REMITTANCE_PURPOSES, type RemittancePurpose } from "../model/values";
import type { RemittanceRefund } from "./refunds";

/** A transfer home through LemFi. Amounts in minor units (pence, paisa). */
export interface Remittance {
  id: string;
  /** "YYYY-MM-DD" (UK day). */
  sentOn: string;
  /** Pounds converted (what you paid, less the fee). */
  sendAmountMinor: number;
  feeMinor: number;
  /** Rupees received, when you know them (LemFi's statement doesn't show them). */
  receiveAmountMinor: number | null;
  receiveCurrency: string;
  recipientName: string | null;
  purpose: RemittancePurpose;
  reference: string | null;
  notes: string | null;
  /** The bank payment that paid for it, if found. */
  fundingTransactionId: string | null;
  fundingAccount: string | null;
  /** The whole amount came back, so it never reached them. Totals take off the money that came back, not this. */
  refunded: boolean;
}

export type RemittanceInput = Omit<Remittance, "id" | "fundingAccount" | "refunded">;

export const PURPOSE_LABELS: Record<RemittancePurpose, string> = {
  home: "Home expenses",
  investment: "Investment",
  friends: "Friends",
  loan: "Loans",
  gift: "Gifts",
  charity: "Charity",
  other: "Other",
};

/** The category a transfer's bank payment is filed under, by purpose ("other" stays on the parent). */
export const PURPOSE_CATEGORY: Record<RemittancePurpose, string> = {
  home: "international-transfers.home",
  investment: "international-transfers.investment",
  friends: "international-transfers.friends",
  loan: "international-transfers.loans",
  gift: "international-transfers.gifts",
  charity: "international-transfers.charity",
  other: "international-transfers",
};

export const isRemittancePurpose = (v: unknown): v is RemittancePurpose => (REMITTANCE_PURPOSES as readonly unknown[]).includes(v);

/** A LemFi payment from one of your accounts with no remittance recorded for it yet. */
export interface WaitingPayment {
  transactionId: string;
  localDate: string;
  /** Positive: what left your account. */
  paidMinor: number;
  account: string;
  description: string;
}

/** Port: storage for remittances. Implemented in src/data/remittances. */
export interface RemittanceRepository {
  list(): Promise<Remittance[]>;
  /** LemFi payments (kind remittance) not yet tied to a remittance, newest first. */
  waitingPayments(): Promise<WaitingPayment[]>;
  create(input: RemittanceInput): Promise<string>;
  /**
   * Sets the purpose of one transfer, or of every transfer to the same recipient, and files their
   * bank payments to match. Returns how many transfers changed.
   */
  setPurpose(remittanceId: string, purpose: RemittancePurpose, sameRecipient: boolean): Promise<number>;
  remove(id: string): Promise<boolean>;
}

export class RemittanceInputError extends Error {
  override name = "RemittanceInputError";
}

/** You paid, in pounds: the converted amount plus the fee. */
export const totalPaidMinor = (r: Pick<Remittance, "sendAmountMinor" | "feeMinor">) => r.sendAmountMinor + r.feeMinor;

/** Rupees per pound on the converted amount, e.g. 372.45. */
export function rateOf(r: Pick<Remittance, "sendAmountMinor" | "receiveAmountMinor">): number | null {
  return r.receiveAmountMinor !== null && r.sendAmountMinor > 0 ? Math.round((r.receiveAmountMinor / r.sendAmountMinor) * 100) / 100 : null;
}

/** Rupees per pound on everything you paid, fee included: the rate you really got. */
export function effectiveRateOf(r: Pick<Remittance, "sendAmountMinor" | "feeMinor" | "receiveAmountMinor">): number | null {
  const paid = totalPaidMinor(r);
  return r.receiveAmountMinor !== null && paid > 0 ? Math.round((r.receiveAmountMinor / paid) * 100) / 100 : null;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const text = (v: unknown, max: number) => {
  const s = typeof v === "string" ? v.trim() : "";
  return s === "" ? null : s.slice(0, max);
};

function money(v: unknown, what: string, allowZero = false): number {
  const m = parseMoneyToMinor(typeof v === "string" ? v : undefined);
  if (m === null || m < 0 || (!allowZero && m === 0)) throw new RemittanceInputError(`Enter ${what} as a number, like 250 or 250.00.`);
  return m;
}

/** Rupees per pound outside these can only be a slip, such as a nought too many. Kept wide so it never needs updating. */
const POSSIBLE_RATE = { min: 100, max: 1000 };

function checkRate(paidMinor: number, receivedMinor: number) {
  const rate = receivedMinor / paidMinor;
  if (rate < POSSIBLE_RATE.min || rate > POSSIBLE_RATE.max) throw new RemittanceInputError(`That makes Rs ${rate.toFixed(2)} to £1. Check the rupees received.`);
}

/**
 * Reads the form. You enter what you paid (as the bank shows it), the fee and the rupees received;
 * the converted amount is what you paid less the fee.
 */
export function parseRemittanceInput(form: Record<string, unknown>, today: string): RemittanceInput {
  const sentOn = typeof form.sentOn === "string" ? form.sentOn : "";
  if (!DATE.test(sentOn) || Number.isNaN(Date.parse(`${sentOn}T00:00:00Z`))) throw new RemittanceInputError("Enter the date you sent it.");
  if (sentOn > today) throw new RemittanceInputError("The date can't be in the future.");
  const paid = money(form.paid, "what you paid");
  const fee = money(form.fee || "0", "the fee", true);
  if (fee >= paid) throw new RemittanceInputError("The fee must be less than what you paid.");
  const received = typeof form.received === "string" && form.received.trim() !== "" ? money(form.received, "the rupees received") : null;
  if (received !== null) checkRate(paid, received);
  const purpose = isRemittancePurpose(form.purpose) ? form.purpose : "home";
  const funding = typeof form.fundingTransactionId === "string" && form.fundingTransactionId !== "" ? form.fundingTransactionId : null;
  return {
    sentOn,
    sendAmountMinor: paid - fee,
    feeMinor: fee,
    receiveAmountMinor: received,
    receiveCurrency: "PKR",
    recipientName: text(form.recipient, 80),
    purpose,
    reference: text(form.reference, 60),
    notes: text(form.notes, 500),
    fundingTransactionId: funding,
  };
}

/** How many days apart a LemFi bank payment and the remittance it paid for can be. */
export const FUNDING_DAYS = 3;
const day = (d: string) => Date.parse(`${d}T00:00:00Z`) / 86_400_000;

/**
 * Finds the bank payment that paid for a remittance entered by hand: the only waiting LemFi payment
 * of the same total within a few days. If there are two, neither is picked.
 */
export function findFunding(input: Pick<RemittanceInput, "sentOn" | "sendAmountMinor" | "feeMinor">, waiting: readonly WaitingPayment[]): string | null {
  const total = totalPaidMinor(input);
  const hits = waiting.filter((w) => w.paidMinor === total && Math.abs(day(w.localDate) - day(input.sentOn)) <= FUNDING_DAYS);
  return hits.length === 1 ? hits[0]!.transactionId : null;
}

/** Records a remittance, tying it to its bank payment when it can. */
export async function recordRemittance(repo: RemittanceRepository, input: RemittanceInput): Promise<{ id: string; linked: boolean }> {
  const waiting = await repo.waitingPayments();
  let fundingTransactionId = input.fundingTransactionId;
  if (fundingTransactionId) {
    if (!waiting.some((w) => w.transactionId === fundingTransactionId)) throw new RemittanceInputError("That bank payment already has a remittance.");
  } else {
    fundingTransactionId = findFunding(input, waiting);
  }
  const id = await repo.create({ ...input, fundingTransactionId });
  return { id, linked: fundingTransactionId !== null };
}

export interface PeriodTotal {
  /** "2030", "2030-12" or a purpose such as "home". */
  key: string;
  /** Transfers sent. */
  count: number;
  /** Paid, less what came back in the period. */
  paidMinor: number;
  /** What came back. */
  refundedMinor: number;
  feeMinor: number;
  /** Rupees received, over the transfers where you entered them. */
  receivedMinor: number;
  /** How many of the transfers have the rupees entered. */
  receivedCount: number;
  /** Rupees per pound, fee included, over the transfers with rupees entered; null if none. */
  effectiveRate: number | null;
}

/** Totals by a key made from the day (sent, or came back) and the purpose. */
function totals(rows: readonly Remittance[], refunds: readonly RemittanceRefund[], keyOf: (day: string, purpose: RemittancePurpose) => string): PeriodTotal[] {
  const map = new Map<string, PeriodTotal & { ratedPaid: number }>();
  const none = (key: string) => ({ key, count: 0, paidMinor: 0, refundedMinor: 0, feeMinor: 0, receivedMinor: 0, receivedCount: 0, effectiveRate: null, ratedPaid: 0 });
  for (const r of refunds) {
    const key = keyOf(r.localDate, r.purpose);
    const t = map.get(key) ?? none(key);
    t.paidMinor -= r.amountMinor;
    t.refundedMinor += r.amountMinor;
    map.set(key, t);
  }
  for (const r of rows) {
    const key = keyOf(r.sentOn, r.purpose);
    const t = map.get(key) ?? none(key);
    t.count += 1;
    t.paidMinor += totalPaidMinor(r);
    t.feeMinor += r.feeMinor;
    if (r.receiveAmountMinor !== null && !r.refunded) {
      t.receivedMinor += r.receiveAmountMinor;
      t.receivedCount += 1;
      t.ratedPaid += totalPaidMinor(r);
    }
    map.set(key, t);
  }
  return [...map.values()]
    .map(({ ratedPaid, ...t }) => ({ ...t, effectiveRate: ratedPaid > 0 ? Math.round((t.receivedMinor / ratedPaid) * 100) / 100 : null }))
    .sort((a, b) => b.key.localeCompare(a.key));
}

export interface RemittanceTotals {
  byYear: PeriodTotal[];
  byMonth: PeriodTotal[];
  byPurpose: PeriodTotal[];
  /** Every transfer; null when there are none. */
  all: PeriodTotal | null;
}

/** Totals by year, by month (newest first) and by purpose (largest first). Money back counts when it arrived. */
export function summariseRemittances(rows: readonly Remittance[], refunds: readonly RemittanceRefund[] = []): RemittanceTotals {
  return {
    byYear: totals(rows, refunds, (d) => d.slice(0, 4)),
    byMonth: totals(rows, refunds, (d) => d.slice(0, 7)),
    byPurpose: totals(rows, refunds, (_, purpose) => purpose).sort((a, b) => b.paidMinor - a.paidMinor),
    all: totals(rows, refunds, () => "all")[0] ?? null,
  };
}

export interface YearToDate {
  year: string;
  /** This year's totals; null when nothing has been sent yet. */
  current: PeriodTotal | null;
  /** Sent last year up to the same day. */
  previousSoFarMinor: number;
  /** Sent in all of last year. */
  previousMinor: number;
}

/** What you sent this year, less what came back, against last year up to the same day. */
export function yearToDate(rows: readonly Remittance[], today: string, refunds: readonly RemittanceRefund[] = []): YearToDate {
  const year = today.slice(0, 4);
  const previousYear = String(Number(year) - 1);
  const lastYear = (upTo: string) => {
    const within = (d: string) => d.startsWith(previousYear) && d.slice(5) <= upTo;
    return rows.reduce((sum, r) => sum + (within(r.sentOn) ? totalPaidMinor(r) : 0), 0) - refunds.reduce((sum, r) => sum + (within(r.localDate) ? r.amountMinor : 0), 0);
  };
  return {
    year,
    current: totals(rows.filter((r) => r.sentOn.startsWith(year)), refunds.filter((r) => r.localDate.startsWith(year)), () => year)[0] ?? null,
    previousSoFarMinor: lastYear(today.slice(5)),
    previousMinor: lastYear("12-31"),
  };
}
