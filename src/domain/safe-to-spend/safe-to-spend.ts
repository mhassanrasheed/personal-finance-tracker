import type { CardSummary, CardTransaction } from "../cards";
import { addDays } from "../dashboard";
import { type AccountReading, type DayMove, valueAt } from "../net-worth";
import { type RecurringItem, upcoming } from "../recurring";
import { daysBetween, type NextPay, nextPay, onePerMonth } from "./payday";
import { repaymentPatterns, skipped } from "./repayments";
import type { BankRepayment, Pay, SpendAccount } from "./repository";

/** What to take off for cards: the usual repayments due before payday, or everything owed. */
export type CardsMode = "repayments" | "owed";
/** An account not heard from for longer than this may be missing money in or out. */
export const STALE_DAYS = 7;

const HOME = "GBP";

export interface AccountLine {
  id: string;
  name: string;
  balanceMinor: number;
  /** The last day the balance is known for. */
  knownTo: string;
  stale: boolean;
  /** What is due to leave this account before payday. */
  dueMinor: number;
  /** How much more is due to leave than it holds, or 0. */
  shortMinor: number;
}

export interface Due {
  key: string;
  kind: "bill" | "subscription" | "repayment" | "owed";
  name: string;
  /** The account it leaves, or null when that can't be told, or for a card's whole balance. */
  account: string | null;
  /** Null for a card's whole balance, which has no day. */
  date: string | null;
  amountMinor: number;
  /** An estimate rather than a fixed price. */
  about: boolean;
  /** Its day has passed and the app hasn't seen it. */
  overdue: boolean;
  /** What is left once this and everything above it is paid. */
  leftMinor: number;
}

export interface SafeToSpend {
  today: string;
  cardsMode: CardsMode;
  /** The day the money has to last until, or null when no regular pay was found and no day was picked. */
  payday: { date: string; picked: boolean; due: boolean } | null;
  /** Today through the day before payday. */
  days: number;
  accounts: AccountLine[];
  /** Current accounts with no balance, so not counted. */
  missing: { id: string; name: string }[];
  heldMinor: number;
  /** Soonest first. */
  dues: Due[];
  dueMinor: number;
  /** Below zero when more is due than you have. */
  leftMinor: number;
  perDayMinor: number;
  /** Pay the app expected but hasn't seen, and whose account isn't up to date enough to tell. */
  unseenPay: { date: string; account: string } | null;
  /** Bills and repayments left out because the account they are paid from has no balance. */
  leftOut: { count: number; minor: number };
  /** Bills and subscriptions expected a while ago that never came, so not taken off. */
  late: string[];
  /** Repeating payments you haven't said yes or no to, so not taken off. */
  toCheck: number;
  /** Cards the figure depends on that haven't been heard from lately. */
  staleCards: { name: string; knownTo: string }[];
}

export interface SafeToSpendInput {
  today: string;
  /** A day picked by hand to last until, instead of payday. */
  until: string | null;
  cardsMode: CardsMode;
  accounts: readonly SpendAccount[];
  moves: readonly (DayMove & { accountId: string })[];
  bankBalances: readonly AccountReading[];
  enteredBalances: readonly AccountReading[];
  pay: readonly Pay[];
  recurring: readonly RecurringItem[];
  cards: readonly CardSummary[];
  cardTransactions: readonly CardTransaction[];
  repayments: readonly BankRepayment[];
}

interface Known {
  account: SpendAccount;
  balanceMinor: number;
  /** Last day the balance holds everything for. */
  knownTo: string;
  /** Last day its transactions are known for. */
  coveredTo: string;
}

const sum = <T>(list: readonly T[], f: (t: T) => number) => list.reduce((s, t) => s + f(t), 0);
const later = (a: string, b: string) => (a > b ? a : b);

function balanceOf(account: SpendAccount, { today, moves, bankBalances, enteredBalances }: SafeToSpendInput): Known | null {
  const bank = bankBalances.filter((r) => r.accountId === account.id);
  const bankDays = new Set(bank.map((r) => r.day));
  const readings = [...bank, ...enteredBalances.filter((r) => r.accountId === account.id && !bankDays.has(r.day))].filter((r) => r.day <= today);
  if (readings.length === 0) return null;
  const last = readings.reduce((a, r) => (r.day > a.day ? r : a));
  const { valueMinor } = valueAt(today, readings, moves.filter((m) => m.accountId === account.id))!;
  const through = account.through && account.through < today ? account.through : account.through ? today : "";
  // A bank that gives a balance gives its transactions too; a balance typed in says nothing about them.
  const lastBank = bank.reduce((a, r) => later(a, r.day), "");
  return { account, balanceMinor: valueMinor, knownTo: later(last.day, through), coveredTo: later(lastBank, through) };
}

/**
 * Whether a payment expected on a day has still to leave the balance. It has when the balance ends before that
 * day, or when the account's transactions cover the day and don't show it. Between the two, a balance you typed
 * in already has it taken off.
 */
const stillToLeave = (date: string, k: Pick<Known, "knownTo" | "coveredTo">) => date > k.knownTo || date <= k.coveredTo;

/** Adds up what current accounts hold and takes off what is due to leave before the next payday. */
export function summariseSafeToSpend(input: SafeToSpendInput): SafeToSpend {
  const { today, until, cardsMode } = input;
  const accounts = input.accounts.filter((a) => a.currency === HOME);
  const known = new Map(accounts.flatMap((a) => {
    const k = balanceOf(a, input);
    return k ? [[a.id, k] as const] : [];
  }));
  const missing = accounts.filter((a) => !known.has(a.id)).map(({ id, name }) => ({ id, name }));
  const missingIds = new Set(missing.map((m) => m.id));

  // --- Payday ---
  const pays = onePerMonth(input.pay);
  const payAccount = accounts.find((a) => a.id === pays.at(-1)?.accountId);
  const payKnown = payAccount && known.get(payAccount.id);
  const next: NextPay | null = nextPay(pays.map((p) => p.date), today, payKnown?.coveredTo ?? payAccount?.through ?? "");
  const payday = until ? { date: until, picked: true, due: false } : next && { date: next.date, picked: false, due: next.due };
  // With no balance at all, or one from after that payday, there is nothing to warn about.
  const unseenPay = next?.unseen && payKnown && payKnown.knownTo < next.unseen ? { date: next.unseen, account: payKnown.account.name } : null;

  // On payday itself, only what is due today can still leave before the pay arrives.
  const lastDay = payday ? later(addDays(payday.date, -1), today) : today;
  const days = daysBetween(today, lastDay) + 1;

  // --- What is due before then ---
  const cards = input.cards.filter((c) => c.card.currency === HOME);
  const cardById = new Map(cards.map((c) => [c.card.id, c]));
  const found: (Omit<Due, "leftMinor"> & { payerId: string | null })[] = [];
  const leftOut = { count: 0, minor: 0 };
  const add = (due: Omit<Due, "leftMinor" | "overdue"> & { payerId: string | null }) => {
    if (due.payerId && missingIds.has(due.payerId)) {
      if (due.date !== null && due.date < today) return; // probably paid already, and there is no balance to tell
      leftOut.count += 1;
      leftOut.minor += due.amountMinor;
    } else found.push({ ...due, overdue: due.date !== null && due.date < today });
  };

  const counted = input.recurring.filter((i) => i.kind === "bill" || i.kind === "subscription");
  if (payday) {
    for (const { item, date } of upcoming(counted, today, days - 1)) {
      const payer = item.payments[0]!.accountId;
      const card = cardById.get(payer);
      if (card) {
        // Paid by card: it leaves your accounts with a later repayment, so it only counts beside everything owed.
        if (cardsMode !== "owed") continue;
      } else {
        const k = known.get(payer);
        if (!k && !missingIds.has(payer)) continue; // a hidden or closed account
        if (k && !stillToLeave(date, k)) continue;
      }
      add({ key: `${item.id}-${date}`, kind: item.kind as "bill" | "subscription", name: item.name, account: item.account, date, amountMinor: item.amountMinor, about: item.varies, payerId: payer });
    }

    if (cardsMode === "owed") {
      for (const c of cards) if (c.owedMinor > 0) add({ key: `owed-${c.card.id}`, kind: "owed", name: c.card.name, account: null, date: null, amountMinor: c.owedMinor, about: false, payerId: null });
    } else {
      for (const { card, payerId, usualMinor, dates } of repaymentPatterns(cards, input.cardTransactions, input.repayments, today, lastDay)) {
        const payer = payerId ? known.get(payerId) : undefined;
        // Without a real balance behind it, what is owed is a guess and no reason to expect less.
        let owed = card.source === "history" ? Infinity : card.owedMinor;
        for (const date of dates) {
          const amountMinor = Math.min(usualMinor, owed);
          if (amountMinor <= 0) break;
          if (payer && !stillToLeave(date, payer)) continue;
          if (skipped(date, today) && (!payer || date <= payer.coveredTo)) continue;
          owed -= amountMinor;
          add({ key: `repay-${card.card.id}-${date}`, kind: "repayment", name: `${card.card.name} repayment`, account: accounts.find((a) => a.id === payerId)?.name ?? null, date, amountMinor, about: true, payerId });
        }
      }
    }
  }

  found.sort((a, b) => (a.date ?? "").localeCompare(b.date ?? "") || a.name.localeCompare(b.name));
  const held = [...known.values()];
  const heldMinor = sum(held, (k) => k.balanceMinor);
  let leftMinor = heldMinor;
  const dues = found.map(({ payerId: _, ...d }): Due => ({ ...d, leftMinor: (leftMinor -= d.amountMinor) }));

  const staleBefore = addDays(today, -STALE_DAYS);
  return {
    today,
    cardsMode,
    payday,
    days,
    accounts: held.map(({ account, balanceMinor, knownTo }) => {
      const dueMinor = sum(found.filter((d) => d.payerId === account.id), (d) => d.amountMinor);
      return { id: account.id, name: account.name, balanceMinor, knownTo, stale: knownTo < staleBefore, dueMinor, shortMinor: Math.max(0, dueMinor - balanceMinor) };
    }),
    missing,
    heldMinor,
    dues,
    dueMinor: heldMinor - leftMinor,
    leftMinor,
    perDayMinor: Math.max(0, Math.floor(leftMinor / days)),
    unseenPay,
    leftOut,
    late: counted.filter((i) => i.status === "late" && (known.has(i.payments[0]!.accountId) || (cardsMode === "owed" && cardById.has(i.payments[0]!.accountId)))).map((i) => i.name),
    toCheck: input.recurring.filter((i) => i.kind === "unsure" && i.status !== "stopped").length,
    staleCards: cardsMode === "owed" ? cards.filter((c) => c.asOf < staleBefore).map((c) => ({ name: c.card.name, knownTo: c.asOf })) : [],
  };
}
