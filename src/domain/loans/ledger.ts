import { balanceChange, type LoanEntry } from "./entry";
import { type MatchedEntry, matchSplitwise } from "./match-splitwise";
import { dropTransferPayments } from "./match-transfers";
import { autoPersonId, NO_NAME, nameKey, readableName } from "./names";

/** The currency the page leads with, and the one your bank accounts and hand-added entries are in. */
export const HOME_CURRENCY = "GBP";

/** A person you named or merged. */
export interface SavedPerson {
  id: string;
  name: string;
}

/** A name you said belongs to a saved person. */
export interface ClaimedName {
  key: string;
  personId: string;
}

export interface LedgerEntry extends MatchedEntry {
  /** What they owe you in this currency after this entry; below zero, you owe them. */
  balanceMinor: number;
}

/** Where you stand with one person in one currency. */
export interface PersonBalance {
  currency: string;
  lentMinor: number;
  paidBackMinor: number;
  borrowedMinor: number;
  repaidMinor: number;
  /** Above zero they owe you, below zero you owe them, zero is settled. */
  balanceMinor: number;
  /** They paid back more than is recorded as lent, so some lending is probably missing. */
  overpaid: boolean;
  /** The balance from Splitwise entries alone, to check against the Splitwise app; null without any. */
  splitwiseMinor: number | null;
}

export interface LoanPerson {
  id: string;
  name: string;
  /** False while the person is only a name found on payments. */
  saved: boolean;
  /** The names found on their payments. */
  names: { key: string; name: string }[];
  /** Newest first. */
  entries: LedgerEntry[];
  /** One per currency, pounds first. */
  balances: PersonBalance[];
  lastDate: string;
}

/** Who each name on a payment belongs to: the person you gave it to, else a saved person of that name. */
function ownerOf(people: readonly SavedPerson[], claimed: readonly ClaimedName[]): (key: string) => string | undefined {
  const byId = new Set(people.map((p) => p.id));
  const owners = new Map(people.map((p) => [nameKey(p.name), p.id]));
  for (const c of claimed) if (byId.has(c.personId)) owners.set(c.key, c.personId);
  return (key) => owners.get(key);
}

/** The address of the person a name on a payment belongs to, stored or not. */
export function personIdOf(people: readonly SavedPerson[], claimed: readonly ClaimedName[]): (name: string) => string {
  const owner = ownerOf(people, claimed);
  return (name) => owner(nameKey(name)) ?? autoPersonId(nameKey(name));
}

const byCurrency = (a: string, b: string) => Number(b === HOME_CURRENCY) - Number(a === HOME_CURRENCY) || a.localeCompare(b);

function balanceOf(currency: string, entries: readonly MatchedEntry[]): PersonBalance {
  const total = { lent: 0, paid_back: 0, borrowed: 0, repaying: 0 };
  for (const e of entries) total[e.type] += e.amountMinor;
  const sum = (list: readonly MatchedEntry[]) => list.reduce((n, e) => n + balanceChange(e), 0);
  const balanceMinor = sum(entries);
  const splitwise = entries.filter((e) => e.source === "splitwise" || e.splitwise);
  return {
    currency,
    lentMinor: total.lent,
    paidBackMinor: total.paid_back,
    borrowedMinor: total.borrowed,
    repaidMinor: total.repaying,
    balanceMinor,
    overpaid: balanceMinor < 0 && total.paid_back > total.lent && total.borrowed === 0,
    splitwiseMinor: splitwise.length ? sum(splitwise) : null,
  };
}

const oldestFirst = (a: LoanEntry, b: LoanEntry) => a.date.localeCompare(b.date) || a.source.localeCompare(b.source) || a.id.localeCompare(b.id);

function toPerson(id: string, saved: SavedPerson | undefined, all: LoanEntry[]): LoanPerson {
  const names = new Map<string, string>();
  for (const e of [...all].sort(oldestFirst)) if (e.personId === null) names.set(nameKey(e.name ?? ""), readableName(e.name ?? "") || NO_NAME);
  const entries = matchSplitwise(all).sort(oldestFirst);
  const running = new Map<string, number>();
  const ledger = entries.map((e): LedgerEntry => {
    const balanceMinor = (running.get(e.currency) ?? 0) + balanceChange(e);
    running.set(e.currency, balanceMinor);
    return { ...e, balanceMinor };
  });
  return {
    id,
    name: saved?.name ?? [...names.values()].at(-1) ?? NO_NAME,
    saved: saved !== undefined,
    names: [...names].map(([key, name]) => ({ key, name })),
    entries: ledger.reverse(),
    balances: [...running.keys()].sort(byCurrency).map((c) => balanceOf(c, entries.filter((e) => e.currency === c))),
    lastDate: entries.at(-1)!.date,
  };
}

/** Puts every loan entry under its person, with a running balance. Latest entry first. */
export function buildLedger(entries: readonly LoanEntry[], people: readonly SavedPerson[], claimed: readonly ClaimedName[]): LoanPerson[] {
  const idOf = personIdOf(people, claimed);
  const groups = new Map<string, LoanEntry[]>();
  for (const e of dropTransferPayments(entries)) {
    const id = e.personId ?? idOf(e.name ?? "");
    groups.set(id, [...(groups.get(id) ?? []), e]);
  }
  const saved = new Map(people.map((p) => [p.id, p]));
  return [...groups]
    .map(([id, list]) => toPerson(id, saved.get(id), list))
    .sort((a, b) => b.lastDate.localeCompare(a.lastDate) || a.name.localeCompare(b.name));
}

export interface PersonLine {
  person: LoanPerson;
  balance: PersonBalance;
}

/** Who owes whom in one currency, largest first. */
export interface CurrencySummary {
  currency: string;
  owedToYou: { minor: number; people: PersonLine[] };
  youOwe: { minor: number; people: PersonLine[] };
  /** Owed to you less what you owe. */
  netMinor: number;
}

export interface LoanSummary {
  home: CurrencySummary;
  /** Other currencies with something outstanding. */
  others: CurrencySummary[];
  /** People with nothing outstanding in any currency. */
  settled: LoanPerson[];
}

export function summariseLoans(people: readonly LoanPerson[]): LoanSummary {
  const inCurrency = (currency: string): CurrencySummary => {
    const lines = people.flatMap((person) => person.balances.filter((b) => b.currency === currency).map((balance) => ({ person, balance })));
    const side = (sign: 1 | -1) => {
      const list = lines
        .filter((l) => Math.sign(l.balance.balanceMinor) === sign)
        .sort((a, b) => Math.abs(b.balance.balanceMinor) - Math.abs(a.balance.balanceMinor));
      return { minor: list.reduce((sum, l) => sum + Math.abs(l.balance.balanceMinor), 0), people: list };
    };
    const [owedToYou, youOwe] = [side(1), side(-1)];
    return { currency, owedToYou, youOwe, netMinor: owedToYou.minor - youOwe.minor };
  };
  const currencies = [...new Set(people.flatMap((p) => p.balances.filter((b) => b.balanceMinor !== 0).map((b) => b.currency)))].sort(byCurrency);
  return {
    home: inCurrency(HOME_CURRENCY),
    others: currencies.filter((c) => c !== HOME_CURRENCY).map(inCurrency),
    settled: people.filter((p) => p.balances.every((b) => b.balanceMinor === 0)),
  };
}

export interface LedgerYear {
  year: string;
  /** What was outstanding after the year's last entry, by currency, pounds first; empty when settled. */
  closing: { currency: string; minor: number }[];
  entries: LedgerEntry[];
}

/** A person's entries (newest first) under their years. */
export function groupByYear(entries: readonly LedgerEntry[]): LedgerYear[] {
  const currencies = [...new Set(entries.map((e) => e.currency))].sort(byCurrency);
  const years = [...new Set(entries.map((e) => e.date.slice(0, 4)))];
  return years.map((year) => ({
    year,
    closing: currencies
      .map((currency) => ({ currency, minor: entries.find((e) => e.currency === currency && e.date.slice(0, 4) <= year)?.balanceMinor ?? 0 }))
      .filter((c) => c.minor !== 0),
    entries: entries.filter((e) => e.date.startsWith(year)),
  }));
}
