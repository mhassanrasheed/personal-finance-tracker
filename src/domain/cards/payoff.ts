import type { TxKind } from "../model/values";
import type { CardAccount, CardTransaction, KnownBalance } from "./card";
import { addMonths, monthEnd, monthOf, monthsBetween } from "./months";

/** Money paid onto a card from your own accounts. Refunds lower the balance too, but aren't repayments. */
export const REPAYMENT_KINDS: ReadonlySet<TxKind> = new Set<TxKind>(["card_repayment", "flex_repayment", "internal_transfer"]);
const INTEREST_KINDS: ReadonlySet<TxKind> = new Set<TxKind>(["interest_charged", "fee"]);

/** How many whole months the averages look back over. */
export const AVERAGE_MONTHS = 6;
/** How many month ends the balance chart shows. */
export const HISTORY_MONTHS = 12;

const isRepayment = (t: CardTransaction) => t.amountMinor > 0 && REPAYMENT_KINDS.has(t.kind);

/** When a card will be cleared. `by` is the month it is paid off in, "YYYY-MM". */
export type Forecast =
  | { status: "cleared" }
  | { status: "clearing"; months: number; by: string }
  | { status: "not-clearing" }
  | { status: "no-history" };

/** Paying `payMinor` a month while spending `newSpendingMinor` on it, from the month after `from`. */
export function forecast(owedMinor: number, payMinor: number, newSpendingMinor: number, from: string): Forecast {
  if (owedMinor <= 0) return { status: "cleared" };
  const net = payMinor - newSpendingMinor;
  if (net <= 0) return { status: "not-clearing" };
  const months = Math.ceil(owedMinor / net);
  return { status: "clearing", months, by: addMonths(from, months) };
}

export interface CardSummary {
  card: CardAccount;
  owedMinor: number;
  /** The last day the balance is known for. */
  asOf: string;
  /** bank: given by the bank; statement: worked out from a balance you entered; history: added up from every transaction since `since`, taking nothing as owed before it. */
  source: "bank" | "statement" | "history";
  /** The day the balance was worked out from: the bank's or statement's day, or the first transaction. */
  since: string | null;
  lastRepayment: { date: string; amountMinor: number } | null;
  repaymentCount: number;
  /** Whole months the averages cover, at most AVERAGE_MONTHS. */
  averagedMonths: number;
  avgRepaymentMinor: number;
  /** Charges less refunds, a month. */
  avgNewSpendingMinor: number;
  /** Interest and fees in the last 12 months, when the card shows any. */
  interestMinor: number;
  forecast: Forecast;
  /** What you owed at the end of each month, ending with the month of `asOf`. */
  history: { month: string; owedMinor: number }[];
}

/** What a transaction adds to the balance owed. */
const owes = (t: CardTransaction) => -t.amountMinor;

/** What you owed at the end of a day, worked back or forward from a known balance. */
export function owedAt(day: string, known: Pick<KnownBalance, "date" | "owedMinor">, txs: readonly CardTransaction[]): number {
  let owed = known.owedMinor;
  for (const t of txs) {
    if (t.date > known.date && t.date <= day) owed += owes(t);
    else if (t.date <= known.date && t.date > day) owed -= owes(t);
  }
  return owed;
}

/**
 * Sums up a card: what you owe now, how much you pay off and spend a month, and when it will be cleared at
 * that rate. Starts from the latest balance the bank gave or you entered (the bank's wins on the same day);
 * without either, it adds up every transaction, taking nothing as owed before the first.
 */
export function summariseCard(card: CardAccount, all: readonly CardTransaction[], known: readonly KnownBalance[]): CardSummary | null {
  const txs = all.filter((t) => t.accountId === card.id).sort((a, b) => a.date.localeCompare(b.date));
  const latest = known
    .filter((k) => k.accountId === card.id)
    .sort((a, b) => b.date.localeCompare(a.date) || (a.source === "bank" ? -1 : 1))[0];
  const first = txs[0]?.date;
  if (!latest && !first) return null;

  const base = latest ?? { date: "0000-01-01", owedMinor: 0 };
  const lastTx = txs[txs.length - 1]?.date ?? base.date;
  const asOf = lastTx > base.date ? lastTx : base.date;
  const owedMinor = owedAt(asOf, base, txs);

  // The averages cover whole months before the one the balance is known in, from the month history starts.
  const current = monthOf(asOf);
  const start = first ? monthOf(first) : current;
  const window = new Set(monthsBetween(addMonths(current, -AVERAGE_MONTHS), addMonths(current, -1)).filter((m) => m >= start));
  const inWindow = txs.filter((t) => window.has(monthOf(t.date)));
  const repaid = inWindow.filter(isRepayment).reduce((s, t) => s + t.amountMinor, 0);
  const spent = inWindow.filter((t) => !isRepayment(t)).reduce((s, t) => s + owes(t), 0);
  const avg = (minor: number) => (window.size ? Math.round(minor / window.size) : 0);
  const avgRepaymentMinor = avg(repaid);
  const avgNewSpendingMinor = avg(spent);

  const repayments = txs.filter(isRepayment);
  const last = repayments[repayments.length - 1];
  const yearAgo = `${addMonths(current, -12)}${asOf.slice(7)}`;
  const interestMinor = txs.filter((t) => INTEREST_KINDS.has(t.kind) && t.amountMinor < 0 && t.date > yearAgo).reduce((s, t) => s + owes(t), 0);

  // Without a known balance, nothing before the first transaction is known.
  const chartFrom = addMonths(current, -(HISTORY_MONTHS - 1));
  const months = monthsBetween(!latest && start > chartFrom ? start : chartFrom, current);

  return {
    card,
    owedMinor,
    asOf,
    source: latest?.source ?? "history",
    since: latest?.date ?? first ?? null,
    lastRepayment: last ? { date: last.date, amountMinor: last.amountMinor } : null,
    repaymentCount: repayments.length,
    averagedMonths: window.size,
    avgRepaymentMinor,
    avgNewSpendingMinor,
    interestMinor,
    forecast: owedMinor <= 0 ? { status: "cleared" } : window.size === 0 ? { status: "no-history" } : forecast(owedMinor, avgRepaymentMinor, avgNewSpendingMinor, current),
    history: months.map((month) => ({ month, owedMinor: month === current ? owedMinor : owedAt(monthEnd(month), base, txs) })),
  };
}
