/** A Monzo pot or Starling space as stored after the last sync. */
export interface StoredPot {
  id: string;
  name: string;
  /** The account it sits in, e.g. "Monzo". */
  account: string;
  currency: string;
  balanceMinor: number;
  goalMinor: number | null;
  closed: boolean;
  /** UK day of the last sync that read it. */
  asOf: string;
}

/** A move between a pot and its account, as it shows on the account: below zero is money into the pot. */
export interface PotTransfer {
  potId: string;
  /** "YYYY-MM-DD" */
  localDate: string;
  amountMinor: number;
}

export interface PotSnapshot {
  potId: string;
  day: string;
  balanceMinor: number;
}

export interface PotMonth {
  /** "YYYY-MM" */
  month: string;
  /** In all pots at the end of the month (today for the current one). */
  balanceMinor: number;
  /** Worked back from transfers rather than read from the bank. */
  estimated: boolean;
}

export interface PotSummary extends StoredPot {
  /** Balance ÷ goal, at most 1; null without a goal. */
  progress: number | null;
  /** This month: moved in and taken out (both positive). */
  inMinor: number;
  outMinor: number;
}

export interface Pots {
  /** Open pots, biggest first. Closed ones are left out. */
  pots: PotSummary[];
  totalMinor: number;
  inThisMonthMinor: number;
  outThisMonthMinor: number;
  /** End-of-month totals for up to the last 12 months, oldest first. */
  months: PotMonth[];
  /** Pots you can't see, with the reason (e.g. a token without the permission). */
  unavailable: { bank: string; reason: string }[];
}

export const POT_MONTHS = 12;

const addMonths = (month: string, n: number) => {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
};
const monthEnd = (month: string) => {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};

/**
 * A pot's balance at the end of a day. Read from a stored snapshot where there is one on or after that day,
 * else worked back from the nearest one after it: each move into the pot after the day is taken off again,
 * each move out put back. Interest paid inside a pot isn't among your transactions, so worked-back balances
 * can be a little off.
 */
export function balanceOn(
  pot: Pick<StoredPot, "id" | "balanceMinor" | "asOf">,
  day: string,
  transfers: readonly PotTransfer[],
  snapshots: readonly PotSnapshot[],
): { balanceMinor: number; estimated: boolean } {
  const exact = snapshots.find((s) => s.potId === pot.id && s.day === day);
  if (exact) return { balanceMinor: exact.balanceMinor, estimated: false };
  const later = snapshots.filter((s) => s.potId === pot.id && s.day > day).sort((a, b) => a.day.localeCompare(b.day))[0];
  const anchor = later ?? { day: pot.asOf, balanceMinor: pot.balanceMinor };
  if (anchor.day <= day) return { balanceMinor: anchor.balanceMinor, estimated: false };
  // Moves after `day` up to the anchor day changed the pot by minus their amount.
  const moved = transfers.filter((t) => t.potId === pot.id && t.localDate > day && t.localDate <= anchor.day).reduce((s, t) => s - t.amountMinor, 0);
  return { balanceMinor: anchor.balanceMinor - moved, estimated: true };
}

/**
 * Your pots today, this month's moves, and the total in them at the end of each month. Months before
 * `historyFrom` (the first day of your bank history) are left out, as nothing before it can be worked back.
 */
export function summarisePots(input: {
  pots: readonly StoredPot[];
  transfers: readonly PotTransfer[];
  snapshots: readonly PotSnapshot[];
  today: string;
  historyFrom: string | null;
  unavailable?: { bank: string; reason: string }[];
}): Pots {
  const { transfers, snapshots, today } = input;
  const month = today.slice(0, 7);
  const thisMonth = transfers.filter((t) => t.localDate.startsWith(month));
  const open = input.pots.filter((p) => !p.closed);
  const pots: PotSummary[] = open
    .map((p) => {
      const own = thisMonth.filter((t) => t.potId === p.id);
      return {
        ...p,
        progress: p.goalMinor && p.goalMinor > 0 ? Math.min(1, Math.max(0, p.balanceMinor / p.goalMinor)) : null,
        inMinor: own.filter((t) => t.amountMinor < 0).reduce((s, t) => s - t.amountMinor, 0),
        outMinor: own.filter((t) => t.amountMinor > 0).reduce((s, t) => s + t.amountMinor, 0),
      };
    })
    .sort((a, b) => b.balanceMinor - a.balanceMinor || a.name.localeCompare(b.name));

  const months: PotMonth[] = [];
  const firstMonth = input.historyFrom ? input.historyFrom.slice(0, 7) : month;
  for (let i = POT_MONTHS - 1; i >= 0; i--) {
    const m = addMonths(month, -i);
    if (m < firstMonth || open.length === 0) continue;
    const day = m === month ? today : monthEnd(m);
    // Closed pots still held money in the past.
    const each = input.pots.map((p) => balanceOn(p, day, transfers, snapshots));
    months.push({ month: m, balanceMinor: each.reduce((s, b) => s + b.balanceMinor, 0), estimated: each.some((b) => b.estimated) });
  }

  return {
    pots,
    totalMinor: pots.reduce((s, p) => s + p.balanceMinor, 0),
    inThisMonthMinor: pots.reduce((s, p) => s + p.inMinor, 0),
    outThisMonthMinor: pots.reduce((s, p) => s + p.outMinor, 0),
    months,
    unavailable: input.unavailable ?? [],
  };
}

/** Port: what the pots summary reads. Implemented in src/data/pots. */
export interface PotRepository {
  pots(): Promise<StoredPot[]>;
  /** Moves between pots and their accounts on or after a day. */
  transfers(from: string): Promise<PotTransfer[]>;
  snapshots(): Promise<PotSnapshot[]>;
  /** Banks whose pots couldn't be read on the last sync, and why. */
  unavailable(): Promise<{ bank: string; reason: string }[]>;
  /** First day of your bank history, or null with none. */
  historyFrom(): Promise<string | null>;
}

export async function loadPots(repo: PotRepository, today: string): Promise<Pots> {
  const [pots, snapshots, unavailable, historyFrom] = await Promise.all([repo.pots(), repo.snapshots(), repo.unavailable(), repo.historyFrom()]);
  const from = historyFrom ?? today;
  const transfers = await repo.transfers(from);
  return summarisePots({ pots, transfers, snapshots, today, historyFrom, unavailable });
}
