import { balanceChange, type LoanEntry } from "./entry";
import { autoPersonId, NO_NAME, nameKey, readableName } from "./names";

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

export interface LedgerEntry extends LoanEntry {
  /** What they owe you after this entry; below zero, you owe them. */
  balanceMinor: number;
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
  lentMinor: number;
  paidBackMinor: number;
  borrowedMinor: number;
  repaidMinor: number;
  /** Above zero they owe you, below zero you owe them, zero is settled. */
  balanceMinor: number;
  lastDate: string;
  /** They paid back more than is recorded as lent, so some lending is probably missing. */
  overpaid: boolean;
}

/** Who each name on a payment belongs to: the person you gave it to, else a saved person of that name. */
function ownerOf(people: readonly SavedPerson[], claimed: readonly ClaimedName[]): (key: string) => string | undefined {
  const byId = new Set(people.map((p) => p.id));
  const owners = new Map(people.map((p) => [nameKey(p.name), p.id]));
  for (const c of claimed) if (byId.has(c.personId)) owners.set(c.key, c.personId);
  return (key) => owners.get(key);
}

function toPerson(id: string, saved: SavedPerson | undefined, entries: LoanEntry[]): LoanPerson {
  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date) || a.source.localeCompare(b.source) || a.id.localeCompare(b.id));
  const names = new Map<string, string>();
  const total = { lent: 0, paid_back: 0, borrowed: 0, repaying: 0 };
  let balanceMinor = 0;
  const ledger = sorted.map((e): LedgerEntry => {
    if (e.personId === null) names.set(nameKey(e.name ?? ""), readableName(e.name ?? "") || NO_NAME);
    total[e.type] += e.amountMinor;
    balanceMinor += balanceChange(e);
    return { ...e, balanceMinor };
  });
  return {
    id,
    name: saved?.name ?? [...names.values()].at(-1) ?? NO_NAME,
    saved: saved !== undefined,
    names: [...names].map(([key, name]) => ({ key, name })),
    entries: ledger.reverse(),
    lentMinor: total.lent,
    paidBackMinor: total.paid_back,
    borrowedMinor: total.borrowed,
    repaidMinor: total.repaying,
    balanceMinor,
    lastDate: sorted.at(-1)!.date,
    overpaid: balanceMinor < 0 && total.paid_back > total.lent && total.borrowed === 0,
  };
}

/** Puts every loan entry under its person, with a running balance. Largest balance first, then by latest entry. */
export function buildLedger(entries: readonly LoanEntry[], people: readonly SavedPerson[], claimed: readonly ClaimedName[]): LoanPerson[] {
  const owner = ownerOf(people, claimed);
  const groups = new Map<string, LoanEntry[]>();
  for (const e of entries) {
    const key = nameKey(e.name ?? "");
    const id = e.personId ?? owner(key) ?? autoPersonId(key);
    groups.set(id, [...(groups.get(id) ?? []), e]);
  }
  const saved = new Map(people.map((p) => [p.id, p]));
  return [...groups]
    .map(([id, list]) => toPerson(id, saved.get(id), list))
    .sort((a, b) => Math.abs(b.balanceMinor) - Math.abs(a.balanceMinor) || b.lastDate.localeCompare(a.lastDate) || a.name.localeCompare(b.name));
}

export interface LoanSummary {
  owedToYou: { minor: number; people: LoanPerson[] };
  youOwe: { minor: number; people: LoanPerson[] };
  settled: LoanPerson[];
  /** Owed to you less what you owe. */
  netMinor: number;
}

export function summariseLoans(people: readonly LoanPerson[]): LoanSummary {
  const side = (sign: 1 | -1) => {
    const list = people.filter((p) => Math.sign(p.balanceMinor) === sign);
    return { minor: list.reduce((sum, p) => sum + Math.abs(p.balanceMinor), 0), people: list };
  };
  const owedToYou = side(1);
  const youOwe = side(-1);
  return { owedToYou, youOwe, settled: people.filter((p) => p.balanceMinor === 0), netMinor: owedToYou.minor - youOwe.minor };
}

export interface LedgerYear {
  year: string;
  /** The balance after the year's last entry. */
  closingMinor: number;
  entries: LedgerEntry[];
}

/** A person's entries (newest first) under their years. */
export function groupByYear(entries: readonly LedgerEntry[]): LedgerYear[] {
  const years: LedgerYear[] = [];
  for (const e of entries) {
    const year = e.date.slice(0, 4);
    if (years.at(-1)?.year !== year) years.push({ year, closingMinor: e.balanceMinor, entries: [] });
    years.at(-1)!.entries.push(e);
  }
  return years;
}
