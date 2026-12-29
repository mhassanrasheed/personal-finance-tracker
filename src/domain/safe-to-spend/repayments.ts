import { type CardSummary, type CardTransaction, REPAYMENT_KINDS } from "../cards";
import { addDays } from "../dashboard";
import { nextDate } from "../recurring";
import { daysBetween, onePerMonth } from "./payday";
import type { BankRepayment } from "./repository";

/** How many past repayments the usual day and amount come from. */
const LOOK_BACK = 6;
/** Longer than this without a repayment, and there is no monthly habit to go on. */
const LAPSED_DAYS = 70;
/** The bank and the card can show one repayment a few days apart. */
const MATCH_DAYS = 5;

export interface RepaymentPattern {
  card: CardSummary;
  /** The account it is paid from, when that can be told. */
  payerId: string | null;
  usualMinor: number;
  /** Expected days after the last repayment seen, oldest first. */
  dates: string[];
}

const median = (n: readonly number[]) => [...n].sort((a, b) => a - b)[Math.floor((n.length - 1) / 2)]!;
const isPair = (c: { date: string; amountMinor: number }, b: BankRepayment) => c.amountMinor === b.amountMinor && Math.abs(daysBetween(c.date, b.date)) <= MATCH_DAYS;

function mostCommon(ids: readonly string[]): string | null {
  const counts = new Map<string, number>();
  for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/**
 * When each card is usually repaid, how much, and from where, up to and including `until`. A repayment counts as
 * made when either side shows it, as one side may not be imported yet.
 */
export function repaymentPatterns(cards: readonly CardSummary[], transactions: readonly CardTransaction[], bank: readonly BankRepayment[], today: string, until: string): RepaymentPattern[] {
  const onCard = new Map(cards.map((c) => [c.card.id, transactions.filter((t) => t.accountId === c.card.id && t.amountMinor > 0 && REPAYMENT_KINDS.has(t.kind))]));
  return cards.flatMap((card) => {
    const own = onCard.get(card.card.id)!;
    const others = [...onCard].flatMap(([id, list]) => (id === card.card.id ? [] : list));
    const kind = card.card.type === "flex" ? "flex_repayment" : "card_repayment";
    const sameKind = bank.filter((b) => b.kind === kind && !others.some((o) => isPair(o, b)));
    const paired = bank.filter((b) => own.some((o) => isPair(o, b)));
    const payerId = mostCommon((paired.length ? paired : sameKind).map((b) => b.accountId));
    // A second card of the same type could be the one being paid, so then only the card's own side is proof.
    const alone = cards.filter((c) => c.card.type === card.card.type).length === 1;
    const seen = onePerMonth([...own, ...(alone ? sameKind : paired)]).slice(-LOOK_BACK);
    const last = seen.at(-1);
    if (!last || seen.length < 2 || daysBetween(last.date, today) > LAPSED_DAYS) return [];
    const day = median(seen.map((s) => Number(s.date.slice(8))));
    const dates: string[] = [];
    for (let d = nextDate(last.date, "monthly", day); d <= until; d = nextDate(d, "monthly", day)) dates.push(d);
    return [{ card, payerId, usualMinor: median(seen.map((s) => s.amountMinor)), dates }];
  });
}

/** A repayment expected this long ago that never showed up was skipped, not late. */
export const skipped = (date: string, today: string) => date < addDays(today, -7);
