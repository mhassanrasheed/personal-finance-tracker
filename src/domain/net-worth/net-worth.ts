import { addMonths, type CardSummary, type CardTransaction, monthEnd, monthOf, owedAt } from "../cards";
import type { DashboardRow } from "../dashboard";
import { balanceChange, HOME_CURRENCY, type LoanPerson, summariseLoans } from "../loans";
import { balanceOn, type PotSnapshot, type PotTransfer, type StoredPot } from "../pots";
import { investedOf } from "../savings";
import type { AccountReading, HeldAccount, InvestmentValue } from "./repository";
import { type DayMove, type Reading, valueAt } from "./value-at";

/** The most month ends the history goes back over, the current month included. */
export const HISTORY_MONTHS = 24;
/** An account that worked back to less than this before its first transaction was new, not missing its past. */
const OPENED_EMPTY_MINOR = 100;

export type LineKind = "account" | "pots" | "investment" | "card" | "loans";

/** One row of the statement: something you have (zero or above) or owe (below zero). */
export interface NetWorthLine {
  kind: LineKind;
  /** The account's or card's id, the investment's name, the account pots sit in, or which side of the loans. */
  id: string;
  name: string;
  valueMinor: number;
  /** The day the value was last read or entered; null for loans, which are added up from their entries. */
  readOn: string | null;
  /** bank: read from the bank; entered: typed in by you; added-up: worked out from transactions alone. */
  source: "bank" | "entered" | "added-up";
  /** Pots, or people, in the row. */
  count?: number;
}

export interface NetWorthMonth {
  /** "YYYY-MM" */
  month: string;
  accountsMinor: number;
  potsMinor: number;
  investmentsMinor: number;
  /** Below zero while you owe on cards. */
  cardsMinor: number;
  /** Owed to you less what you owe. */
  loansMinor: number;
  totalMinor: number;
  /** Some of it was worked back from a later balance rather than known at the time. */
  workedBack: boolean;
}

export interface NetWorth {
  totalMinor: number;
  have: NetWorthLine[];
  haveMinor: number;
  owe: NetWorthLine[];
  /** Above zero. */
  oweMinor: number;
  /** Accounts with no balance yet, so not in the total. */
  missing: { id: string; name: string }[];
  /** Paid into investments (less what came back) that no entered investment accounts for. */
  uncountedInvestedMinor: number;
  /** Money in other currencies, which isn't converted or counted. */
  otherCurrencies: { name: string; currency: string; minor: number }[];
  /** Month ends, oldest first, ending with today. Empty until everything has a value, as gaps would look like losses. */
  months: NetWorthMonth[];
  /** Against the end of last month. */
  thisMonthMinor: number | null;
  /** Against a year ago, or the first month shown when that is later. */
  longer: { since: string; changeMinor: number; months: number } | null;
}

export interface NetWorthInput {
  today: string;
  accounts: readonly HeldAccount[];
  moves: readonly (DayMove & { accountId: string })[];
  bankBalances: readonly AccountReading[];
  enteredBalances: readonly AccountReading[];
  investmentValues: readonly InvestmentValue[];
  /** Bank rows, to find money paid into investments. */
  rows: readonly DashboardRow[];
  pots: readonly StoredPot[];
  potTransfers: readonly PotTransfer[];
  potSnapshots: readonly PotSnapshot[];
  cards: readonly CardSummary[];
  cardTransactions: readonly CardTransaction[];
  people: readonly LoanPerson[];
}

const sum = <T>(list: readonly T[], f: (t: T) => number) => list.reduce((s, t) => s + f(t), 0);
const dayBefore = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
const latest = <T extends Reading>(readings: readonly T[]) => readings.reduce<T | null>((a, r) => (!a || r.day > a.day ? r : a), null);
const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

function groupBy<T>(list: readonly T[], key: (t: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const t of list) {
    const k = key(t);
    const group = out.get(k);
    if (group) group.push(t);
    else out.set(k, [t]);
  }
  return out;
}

/**
 * Money paid into each investment, by name: the one a payment names, or the only one there is. A value you
 * enter already holds everything paid in by then; between entries, payments are added on so that money moved
 * from the bank doesn't drop out of the total.
 */
function placeInvested(rows: readonly DashboardRow[], names: readonly string[]): { byName: Map<string, DayMove[]>; uncountedMinor: number } {
  const byName = new Map<string, DayMove[]>(names.map((n) => [n, []]));
  let uncountedMinor = 0;
  for (const r of rows) {
    const amountMinor = investedOf(r);
    if (amountMinor === 0) continue;
    const text = squash(r.description);
    const name = names.find((n) => squash(n) !== "" && text.includes(squash(n))) ?? (names.length === 1 ? names[0] : undefined);
    if (name === undefined) uncountedMinor += amountMinor;
    else byName.get(name)!.push({ day: r.localDate, amountMinor });
  }
  return { byName, uncountedMinor: Math.max(0, uncountedMinor) };
}

/** Totals everything you have and owe in pounds, today and at each month end. */
export function summariseNetWorth(input: NetWorthInput): NetWorth {
  const { today } = input;
  const inPounds = (x: { currency: string }) => x.currency === HOME_CURRENCY;

  const movesOf = groupBy(input.moves, (m) => m.accountId);
  const bankOf = groupBy(input.bankBalances, (r) => r.accountId);
  const enteredOf = groupBy(input.enteredBalances, (r) => r.accountId);
  const held = input.accounts.filter(inPounds).map((account) => {
    const bank = bankOf.get(account.id) ?? [];
    const bankDays = new Set(bank.map((r) => r.day));
    // On a day with both, the bank's own balance wins.
    const entered = (enteredOf.get(account.id) ?? []).filter((r) => !bankDays.has(r.day));
    return { account, bank, readings: [...bank, ...entered], moves: movesOf.get(account.id) ?? [] };
  });
  const known = held.filter((h) => h.readings.length > 0);
  const missing = held.filter((h) => h.readings.length === 0).map((h) => ({ id: h.account.id, name: h.account.name }));

  const valuesOf = groupBy(input.investmentValues, (v) => v.name);
  const names = [...valuesOf.keys()];
  const { byName, uncountedMinor } = placeInvested(input.rows, names);
  const investments = names.map((name) => ({ name, readings: valuesOf.get(name)!, moves: byName.get(name)! }));

  const pots = input.pots.filter(inPounds);
  const cardTxs = groupBy(input.cardTransactions, (t) => t.accountId);
  const cards = input.cards.filter((c) => inPounds(c.card)).map((s) => ({ s, base: { date: s.asOf, owedMinor: s.owedMinor }, txs: cardTxs.get(s.card.id) ?? [] }));
  const loans = summariseLoans(input.people);
  const loanMoves: DayMove[] = input.people.flatMap((p) => p.entries.filter(inPounds).map((e) => ({ day: e.date, amountMinor: balanceChange(e) })));

  // --- Today, row by row ---
  const lines: NetWorthLine[] = [
    ...known.map(({ account, bank, readings, moves }): NetWorthLine => {
      const last = latest(readings)!;
      return { kind: "account", id: account.id, name: account.name, valueMinor: valueAt(today, readings, moves)!.valueMinor, readOn: last.day, source: bank.some((r) => r.day === last.day) ? "bank" : "entered" };
    }),
    ...[...groupBy(pots.filter((p) => !p.closed), (p) => p.account)].map(
      ([account, list]): NetWorthLine => ({ kind: "pots", id: account, name: account, valueMinor: sum(list, (p) => p.balanceMinor), readOn: list.map((p) => p.asOf).sort()[0]!, source: "bank", count: list.length }),
    ),
    ...investments.map(
      ({ name, readings, moves }): NetWorthLine => ({ kind: "investment", id: name, name, valueMinor: valueAt(today, readings, moves)!.valueMinor, readOn: latest(readings)!.day, source: "entered" }),
    ),
    ...cards.map(({ s }): NetWorthLine => ({
      kind: "card",
      id: s.card.id,
      name: s.card.name,
      valueMinor: 0 - s.owedMinor,
      readOn: s.asOf,
      source: s.source === "bank" ? "bank" : s.source === "statement" ? "entered" : "added-up",
    })),
  ];
  if (loans.home.owedToYou.minor > 0) lines.push({ kind: "loans", id: "owed-to-you", name: "Owed to you", valueMinor: loans.home.owedToYou.minor, readOn: null, source: "added-up", count: loans.home.owedToYou.people.length });
  if (loans.home.youOwe.minor > 0) lines.push({ kind: "loans", id: "you-owe", name: "Borrowed", valueMinor: -loans.home.youOwe.minor, readOn: null, source: "added-up", count: loans.home.youOwe.people.length });

  // A cleared card stays with what you owe; an overdrawn account moves there.
  const owes = (l: NetWorthLine) => l.valueMinor < 0 || (l.kind === "card" && l.valueMinor === 0);
  const have = lines.filter((l) => !owes(l));
  const owe = lines.filter(owes);
  const haveMinor = sum(have, (l) => l.valueMinor);
  const oweMinor = 0 - sum(owe, (l) => l.valueMinor);

  // --- Month ends ---
  const at = (month: string, day: string): NetWorthMonth => {
    const accounts = known.map((h) => valueAt(day, h.readings, h.moves)!);
    const worth = investments.map((i) => valueAt(day, i.readings, i.moves)!);
    // Pots closed since still held money then; today only open ones count, as in the rows above.
    const inPots = pots.filter((p) => day !== today || !p.closed).map((p) => (day === today ? { balanceMinor: p.balanceMinor, estimated: false } : balanceOn(p, day, input.potTransfers, input.potSnapshots)));
    const parts = {
      accountsMinor: sum(accounts, (a) => a.valueMinor),
      potsMinor: sum(inPots, (p) => p.balanceMinor),
      investmentsMinor: sum(worth, (w) => w.valueMinor),
      cardsMinor: 0 - sum(cards, (c) => (day === today ? c.s.owedMinor : owedAt(day, c.base, c.txs))),
      loansMinor: sum(loanMoves, (m) => (m.day <= day ? m.amountMinor : 0)),
    };
    return {
      month,
      ...parts,
      totalMinor: parts.accountsMinor + parts.potsMinor + parts.investmentsMinor + parts.cardsMinor + parts.loansMinor,
      workedBack: accounts.some((a) => a.workedBack) || worth.some((w) => w.workedBack) || inPots.some((p) => p.estimated),
    };
  };

  const current = monthOf(today);
  const months: NetWorthMonth[] = [];
  const complete = missing.length === 0 && !(names.length === 0 && uncountedMinor > 0);
  const first = complete ? firstMonth(known, cards) : null;
  if (first) {
    const from = [first, addMonths(current, -(HISTORY_MONTHS - 1))].sort()[1]!;
    for (let m = from; m <= current; m = addMonths(m, 1)) months.push(at(m, m === current ? today : monthEnd(m)));
  }

  const last = months.length - 1;
  const now = months[last];
  const back = months[Math.max(0, last - 12)];
  return {
    totalMinor: haveMinor - oweMinor,
    have,
    haveMinor,
    owe,
    oweMinor,
    missing,
    uncountedInvestedMinor: uncountedMinor,
    otherCurrencies: [
      ...input.accounts.filter((a) => !inPounds(a)).flatMap((a) => {
        const v = valueAt(today, [...(enteredOf.get(a.id) ?? []), ...(bankOf.get(a.id) ?? [])], movesOf.get(a.id) ?? []);
        return v ? [{ name: a.name, currency: a.currency, minor: v.valueMinor }] : [];
      }),
      ...input.pots.filter((p) => !inPounds(p) && !p.closed).map((p) => ({ name: p.name, currency: p.currency, minor: p.balanceMinor })),
      ...input.cards.filter((c) => !inPounds(c.card)).map((c) => ({ name: c.card.name, currency: c.card.currency, minor: -c.owedMinor })),
      ...loans.others.map((o) => ({ name: "Loans", currency: o.currency, minor: o.netMinor })),
    ].filter((o) => o.minor !== 0),
    months,
    thisMonthMinor: last >= 1 ? now!.totalMinor - months[last - 1]!.totalMinor : null,
    longer: last >= 2 ? { since: back!.month, changeMinor: now!.totalMinor - back!.totalMinor, months: last - months.indexOf(back!) } : null,
  };
}

/**
 * The first month every account and card has transactions for. Before an account's first transaction its
 * balance can't be followed, so money moving through it would look like a gain or loss. An account that works
 * back to nothing before then was simply new, and doesn't hold the start back.
 */
function firstMonth(accounts: readonly { readings: readonly Reading[]; moves: readonly DayMove[] }[], cards: readonly { base: { date: string; owedMinor: number }; txs: readonly CardTransaction[] }[]): string | null {
  const starts = [
    ...accounts.map((a) => ({ days: a.moves.map((m) => m.day), before: (day: string) => valueAt(day, a.readings, a.moves)!.valueMinor })),
    ...cards.map((c) => ({ days: c.txs.map((t) => t.date), before: (day: string) => owedAt(day, c.base, c.txs) })),
  ]
    .filter((x) => x.days.length > 0)
    .map((x) => {
      const day = x.days.reduce((a, b) => (b < a ? b : a));
      return { month: monthOf(day), held: Math.abs(x.before(dayBefore(day))) >= OPENED_EMPTY_MINOR };
    });
  if (starts.length === 0) return null;
  const cut = starts.filter((s) => s.held).map((s) => s.month);
  return cut.length ? cut.sort().at(-1)! : starts.map((s) => s.month).sort()[0]!;
}
