import { type CardRepository, loadCards } from "../cards";
import { addDays, type DashboardRepository } from "../dashboard";
import type { NetWorthRepository } from "../net-worth";
import type { PotRepository } from "../pots";
import { loadRecurring, type RecurringRepository } from "../recurring";
import { addMonths, investedOf, sentHomeOf } from "../savings";
import type { SafeToSpendRepository } from "./repository";
import { type CardsMode, type SafeToSpend, summariseSafeToSpend } from "./safe-to-spend";

export interface SafeToSpendSources {
  safe: SafeToSpendRepository;
  balances: Pick<NetWorthRepository, "moves" | "bankBalances" | "enteredBalances">;
  cards: CardRepository;
  recurring: RecurringRepository;
  pots: Pick<PotRepository, "pots">;
  rows: Pick<DashboardRepository, "rowsBetween">;
}

export interface SafeToSpendPageData extends SafeToSpend {
  /** In open pots, which aren't counted. */
  potsMinor: number;
  /** A usual month of what is your choice to move, so isn't taken off. */
  usual: { sentHomeMinor: number; investedMinor: number };
}

/** How far ahead a day can be picked. */
export const MAX_DAYS_AHEAD = 62;
const HISTORY_DAYS = 400;
const USUAL_MONTHS = 6;

/** Reads a day to last until. Null for anything but a day after today and within two months. */
export function parseUntil(input: unknown, today: string): string | null {
  if (typeof input !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(input)) return null;
  const at = new Date(`${input}T00:00:00Z`);
  if (Number.isNaN(at.getTime()) || at.toISOString().slice(0, 10) !== input) return null;
  return input > today && input <= addDays(today, MAX_DAYS_AHEAD) ? input : null;
}

export async function loadSafeToSpend(from: SafeToSpendSources, today: string, options: { until: string | null; cardsMode: CardsMode }): Promise<SafeToSpendPageData> {
  const since = addDays(today, -HISTORY_DAYS);
  const accounts = await from.safe.accounts();
  const [moves, bankBalances, enteredBalances, pay, repayments, recurring, overview, pots] = await Promise.all([
    from.balances.moves(accounts.map((a) => a.id)),
    from.balances.bankBalances(),
    from.balances.enteredBalances(),
    from.safe.pay(since),
    from.safe.repayments(since),
    loadRecurring(from.recurring, today),
    loadCards(from.cards),
    from.pots.pots(),
  ]);

  // Whole months only, and only those every current account has reached the end of.
  const reached = accounts.reduce((a, { through }) => (through && through < a ? through : a), today).slice(0, 7);
  const first = addMonths(reached, -USUAL_MONTHS);
  const [cardTransactions, rows] = await Promise.all([from.cards.transactions(overview.cards.map((c) => c.card.id)), from.rows.rowsBetween(`${first}-01`, addDays(`${reached}-01`, -1))]);
  const months = new Set(rows.map((r) => r.localDate.slice(0, 7))).size || 1;
  const usually = (minor: number) => Math.max(0, Math.round(minor / months));

  return {
    ...summariseSafeToSpend({ today, ...options, accounts, moves, bankBalances, enteredBalances, pay, recurring: recurring.items, cards: overview.cards, cardTransactions, repayments }),
    potsMinor: pots.reduce((s, p) => (p.closed || p.currency !== "GBP" ? s : s + p.balanceMinor), 0),
    usual: { sentHomeMinor: usually(rows.reduce((s, r) => s + sentHomeOf(r), 0)), investedMinor: usually(rows.reduce((s, r) => s + investedOf(r), 0)) },
  };
}
