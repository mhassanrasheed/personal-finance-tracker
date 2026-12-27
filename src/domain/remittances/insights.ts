import type { ClaimedName, SavedPerson } from "../loans/ledger";
import { nameKey, NO_NAME, readableName } from "../loans/names";
import { REMITTANCE_PURPOSES, type RemittancePurpose } from "../model/values";
import type { RemittanceRefund } from "./refunds";
import { effectiveRateOf, type Remittance, totalPaidMinor, yearToDate } from "./remittance";

/** How many months the monthly chart shows, ending with the current one. */
export const INSIGHT_MONTHS = 12;
/** How many people and transfers the lists show. */
export const TOP_RECIPIENTS = 5;
export const BIGGEST_TRANSFERS = 5;

/** Purposes that count as "sent home" on the Overview and Savings: everything but loans. */
export const countsAsSentHome = (p: RemittancePurpose) => p !== "loan";

export type ByPurpose = Record<RemittancePurpose, number>;
const noPurposes = (): ByPurpose => Object.fromEntries(REMITTANCE_PURPOSES.map((p) => [p, 0])) as ByPurpose;

export interface PeriodInsight {
  /** "2030" or "2030-04". */
  key: string;
  count: number;
  /** Paid, fees included, less what came back in the period. */
  paidMinor: number;
  feeMinor: number;
  /** The same for each purpose. */
  byPurpose: ByPurpose;
  /** Paid less loans: what the Overview and Savings call sent home. */
  sentHomeMinor: number;
}

export interface YearInsight extends PeriodInsight {
  /** Against the year before; null when there is no year before or it sent nothing. */
  change: number | null;
  /** Fees as a share of what you paid; null when nothing was paid. */
  feeShare: number | null;
}

export interface IncomeMonth {
  month: string;
  incomeMinor: number;
  /** Sent home as Savings counts it (bank payments, loans left out). */
  sentHomeMinor: number;
}

export interface IncomeShare {
  /** "2030" or "2030-04". */
  key: string;
  incomeMinor: number;
  sentHomeMinor: number;
  /** Sent home ÷ income; null without income. */
  share: number | null;
}

export interface RatePoint {
  sentOn: string;
  /** Rupees per pound, fee included. */
  rate: number;
  paidMinor: number;
}

export interface RateMonth {
  month: string;
  /** Rupees per pound over the month's transfers with rupees known, weighted by what you paid. */
  rate: number;
  count: number;
}

export interface Recipient {
  /** A saved person's id, or the name's key. */
  key: string;
  name: string;
  count: number;
  paidMinor: number;
  /** Paid each year, newest first. */
  byYear: { year: string; paidMinor: number }[];
  /** Their largest purpose by money. */
  mainPurpose: RemittancePurpose;
}

export interface HomeYear {
  year: string;
  /** Sent for home expenses, fees included. */
  paidMinor: number;
  count: number;
  /** Months counted: 12 for a finished year, up to this one for the current year. */
  months: number;
  perMonthMinor: number;
  /** Against the year before; for this year, against last year up to the same day. Null without one to compare. */
  change: number | null;
  changeMinor: number | null;
  /** Share of everything sent that year; null when nothing was sent. */
  share: number | null;
  /** Whether this is the current, unfinished year. */
  soFar: boolean;
}

export interface HomeMonth {
  month: string;
  paidMinor: number;
  count: number;
}

export interface HomeExpenses {
  /** Newest first. */
  years: HomeYear[];
  /** Each year's months, January on (up to this month for the current year). */
  monthsOf(year: string): HomeMonth[];
}

/**
 * Money sent for home expenses each year. Finished years compare with the whole year before; the current
 * year compares with last year up to the same day, and averages over the months so far. Money that came back
 * comes off the month it arrived.
 */
export function homeExpenses(list: readonly Remittance[], today: string, refunds: readonly RemittanceRefund[] = []): HomeExpenses {
  const rows = list.filter((r) => r.purpose === "home" && r.sentOn <= today);
  const all = list.filter((r) => r.sentOn <= today);
  const year = today.slice(0, 4);
  const returned = refunds.filter((r) => r.localDate <= today);
  const returnedHome = returned.filter((r) => r.purpose === "home");
  /** Sent on days starting with `prefix`, up to a day of the year, less what came back on them. */
  const net = (rs: readonly Remittance[], back: readonly RemittanceRefund[], prefix: string, upTo = "12-31") => {
    const within = (d: string) => d.startsWith(prefix) && d.slice(5) <= upTo;
    return rs.reduce((s, r) => s + (within(r.sentOn) ? totalPaidMinor(r) : 0), 0) - back.reduce((s, r) => s + (within(r.localDate) ? r.amountMinor : 0), 0);
  };
  const years = [...new Set([...rows.map((r) => r.sentOn), ...returnedHome.map((r) => r.localDate)].map((d) => d.slice(0, 4)))].sort().reverse();
  return {
    years: years.map((y) => {
      const soFar = y === year;
      const paidMinor = net(rows, returnedHome, y);
      const months = soFar ? Number(today.slice(5, 7)) : 12;
      const prev = String(Number(y) - 1);
      const before = net(rows, returnedHome, prev, soFar ? today.slice(5) : "12-31");
      const total = net(all, returned, y);
      return {
        year: y,
        paidMinor,
        count: rows.filter((r) => r.sentOn.startsWith(y)).length,
        months,
        perMonthMinor: Math.round(paidMinor / months),
        change: before > 0 ? (paidMinor - before) / before : null,
        changeMinor: years.includes(prev) || before > 0 ? paidMinor - before : null,
        share: ratio(paidMinor, total),
        soFar,
      };
    }),
    monthsOf(y) {
      const last = y === year ? Number(today.slice(5, 7)) : 12;
      return Array.from({ length: last }, (_, i) => {
        const m = `${y}-${String(i + 1).padStart(2, "0")}`;
        return { month: m, paidMinor: net(rows, returnedHome, m), count: rows.filter((r) => r.sentOn.startsWith(m)).length };
      });
    },
  };
}

export interface RemittanceInsights {
  today: string;
  /** Years with any transfer, newest first. */
  years: YearInsight[];
  /** The last INSIGHT_MONTHS calendar months, oldest first; the last one is the current month. */
  months: PeriodInsight[];
  yearToDate: { year: string; paidMinor: number; count: number; previousSoFarMinor: number; previousMinor: number; change: number | null };
  income: { months: IncomeShare[]; years: IncomeShare[] };
  habits: {
    averageMinor: number;
    medianMinor: number;
    /** Transfers a month, from the first transfer's month to this one. */
    perMonth: number;
    /** Half the transfers go out on or before this day of the month. */
    medianDay: number;
    /** The 7-day stretch of the month most transfers fall in, e.g. [1, 7]. */
    busiestDays: [number, number];
  } | null;
  fees: {
    /** Transfers with a fee recorded (LemFi's statement shows what you paid, fee included, with no split). */
    withFee: number;
    /** Months with a fee recorded, cheapest and dearest by fee as a share of what you paid. */
    cheapest: { month: string; feeShare: number } | null;
    dearest: { month: string; feeShare: number } | null;
  };
  rates: {
    points: RatePoint[];
    months: RateMonth[];
    best: RatePoint | null;
    worst: RatePoint | null;
    /** Transfers without the rupees received: left out of the rates. */
    unknown: number;
  };
  recipients: Recipient[];
  biggest: Remittance[];
  total: number;
}

const month = (d: string) => d.slice(0, 7);
const ratio = (a: number, b: number) => (b > 0 ? a / b : null);

function addMonths(m: string, n: number): string {
  const [y, mo] = m.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, mo - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}

function period(key: string, rows: readonly Remittance[], refunds: readonly RemittanceRefund[] = []): PeriodInsight {
  const byPurpose = noPurposes();
  let paidMinor = 0;
  let feeMinor = 0;
  for (const r of rows) {
    const paid = totalPaidMinor(r);
    byPurpose[r.purpose] += paid;
    paidMinor += paid;
    feeMinor += r.feeMinor;
  }
  for (const r of refunds) {
    byPurpose[r.purpose] -= r.amountMinor;
    paidMinor -= r.amountMinor;
  }
  return { key, count: rows.length, paidMinor, feeMinor, byPurpose, sentHomeMinor: paidMinor - byPurpose.loan };
}

const groupBy = <T>(rows: readonly T[], keyOf: (r: T) => string) => {
  const map = new Map<string, T[]>();
  for (const r of rows) map.set(keyOf(r), [...(map.get(keyOf(r)) ?? []), r]);
  return map;
};

function median(sorted: readonly number[]): number {
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : Math.round((sorted[mid - 1]! + sorted[mid]!) / 2);
}

/** Who a transfer went to: the saved person a name belongs to (as merged on the Loans page), else the name itself. */
export function recipientOf(name: string | null, people: readonly SavedPerson[], names: readonly ClaimedName[]): { key: string; name: string } {
  if (!name?.trim()) return { key: "", name: NO_NAME };
  const key = nameKey(name);
  const claimed = names.find((n) => n.key === key);
  const person = claimed && people.find((p) => p.id === claimed.personId);
  return person ? { key: person.id, name: person.name } : { key, name: readableName(name) };
}

function shares(rows: readonly IncomeMonth[], keyOf: (m: IncomeMonth) => string): IncomeShare[] {
  return [...groupBy(rows, keyOf)].map(([key, ms]) => {
    const incomeMinor = ms.reduce((s, m) => s + m.incomeMinor, 0);
    const sentHomeMinor = ms.reduce((s, m) => s + m.sentHomeMinor, 0);
    return { key, incomeMinor, sentHomeMinor, share: ratio(sentHomeMinor, incomeMinor) };
  });
}

/**
 * Trends in what you send home, from your recorded transfers (LemFi statements and ones added by hand).
 * Amounts are what you paid, fees included. Loans are shown as their own purpose but, as on the Overview
 * and Savings, aren't part of "sent home". Share of income uses Savings' months so the two pages agree.
 * Money that came back comes off the period it arrived in; a transfer returned in full is left out of the lists
 * of people, rates and biggest transfers, since it never got there.
 */
export function remittanceInsights(
  list: readonly Remittance[],
  opts: { today: string; people?: readonly SavedPerson[]; names?: readonly ClaimedName[]; income?: readonly IncomeMonth[]; refunds?: readonly RemittanceRefund[] },
): RemittanceInsights {
  const { today } = opts;
  const rows = list.filter((r) => r.sentOn <= today);
  const refunds = (opts.refunds ?? []).filter((r) => r.localDate <= today);
  const arrived = rows.filter((r) => !r.refunded);
  const year = today.slice(0, 4);

  const byYear = groupBy(rows, (r) => r.sentOn.slice(0, 4));
  const backByYear = groupBy(refunds, (r) => r.localDate.slice(0, 4));
  const inYear = (y: string) => period(y, byYear.get(y) ?? [], backByYear.get(y));
  const yearKeys = [...new Set([...byYear.keys(), ...backByYear.keys()])].sort().reverse();
  const years: YearInsight[] = yearKeys.map((key) => {
    const p = inYear(key);
    const beforePaid = inYear(String(Number(key) - 1)).paidMinor;
    return { ...p, change: beforePaid > 0 ? (p.paidMinor - beforePaid) / beforePaid : null, feeShare: ratio(p.feeMinor, p.paidMinor) };
  });

  const byMonth = groupBy(rows, (r) => month(r.sentOn));
  const backByMonth = groupBy(refunds, (r) => month(r.localDate));
  const current = month(today);
  const months = Array.from({ length: INSIGHT_MONTHS }, (_, i) => addMonths(current, i - INSIGHT_MONTHS + 1)).map((m) => period(m, byMonth.get(m) ?? [], backByMonth.get(m)));

  const soFar = yearToDate(rows, today, refunds);
  const sum = (rs: readonly Remittance[]) => rs.reduce((s, r) => s + totalPaidMinor(r), 0);
  const ytdPaid = soFar.current?.paidMinor ?? 0;
  const { previousSoFarMinor, previousMinor } = soFar;

  const paid = rows.map(totalPaidMinor).sort((a, b) => a - b);
  const days = rows.map((r) => Number(r.sentOn.slice(8, 10))).sort((a, b) => a - b);
  let busiestDays: [number, number] = [1, 7];
  let most = -1;
  for (let start = 1; start <= 25; start += 1) {
    const n = days.filter((d) => d >= start && d < start + 7).length;
    if (n > most) {
      most = n;
      busiestDays = [start, start + 6];
    }
  }
  const first = rows.length ? rows.map((r) => month(r.sentOn)).sort()[0]! : current;
  const [fy, fm] = first.split("-").map(Number) as [number, number];
  const [cy, cm] = current.split("-").map(Number) as [number, number];
  const spanMonths = (cy - fy) * 12 + (cm - fm) + 1;

  const feeMonths = [...byMonth]
    .map(([m, rs]) => ({ month: m, p: period(m, rs) }))
    .filter(({ p }) => p.feeMinor > 0)
    .map(({ month: m, p }) => ({ month: m, feeShare: p.feeMinor / p.paidMinor }))
    .sort((a, b) => a.feeShare - b.feeShare || a.month.localeCompare(b.month));

  const points: RatePoint[] = arrived
    .map((r) => ({ sentOn: r.sentOn, rate: effectiveRateOf(r), paidMinor: totalPaidMinor(r) }))
    .filter((p): p is RatePoint => p.rate !== null)
    .sort((a, b) => a.sentOn.localeCompare(b.sentOn));
  const rateMonths: RateMonth[] = [...groupBy(points, (p) => month(p.sentOn))]
    .map(([m, ps]) => {
      const weight = ps.reduce((s, p) => s + p.paidMinor, 0);
      return { month: m, rate: Math.round((ps.reduce((s, p) => s + p.rate * p.paidMinor, 0) / weight) * 100) / 100, count: ps.length };
    })
    .sort((a, b) => a.month.localeCompare(b.month));
  const byRate = [...points].sort((a, b) => b.rate - a.rate || a.sentOn.localeCompare(b.sentOn));

  const people = opts.people ?? [];
  const names = opts.names ?? [];
  const recipients: Recipient[] = [...groupBy(arrived, (r) => recipientOf(r.recipientName, people, names).key)]
    .map(([key, rs]) => {
      const p = period(key, rs);
      const mainPurpose = REMITTANCE_PURPOSES.reduce((best, x) => (p.byPurpose[x] > p.byPurpose[best] ? x : best), REMITTANCE_PURPOSES[0]);
      return {
        key,
        name: recipientOf(rs[0]!.recipientName, people, names).name,
        count: rs.length,
        paidMinor: p.paidMinor,
        byYear: [...groupBy(rs, (r) => r.sentOn.slice(0, 4))].map(([y, ys]) => ({ year: y, paidMinor: sum(ys) })).sort((a, b) => b.year.localeCompare(a.year)),
        mainPurpose,
      };
    })
    .sort((a, b) => b.paidMinor - a.paidMinor || a.name.localeCompare(b.name));

  const income = opts.income ?? [];
  return {
    today,
    years,
    months,
    yearToDate: {
      year,
      paidMinor: ytdPaid,
      count: soFar.current?.count ?? 0,
      previousSoFarMinor,
      previousMinor,
      change: previousSoFarMinor > 0 ? (ytdPaid - previousSoFarMinor) / previousSoFarMinor : null,
    },
    income: {
      months: shares(income, (m) => m.month).sort((a, b) => a.key.localeCompare(b.key)),
      years: shares(income, (m) => m.month.slice(0, 4)).sort((a, b) => b.key.localeCompare(a.key)),
    },
    habits: rows.length
      ? {
          averageMinor: Math.round(paid.reduce((s, p) => s + p, 0) / paid.length),
          medianMinor: median(paid),
          perMonth: Math.round((rows.length / spanMonths) * 10) / 10,
          medianDay: median(days),
          busiestDays,
        }
      : null,
    fees: { withFee: rows.filter((r) => r.feeMinor > 0).length, cheapest: feeMonths[0] ?? null, dearest: feeMonths.length > 1 ? feeMonths[feeMonths.length - 1]! : null },
    rates: { points, months: rateMonths, best: byRate[0] ?? null, worst: byRate.length > 1 ? byRate[byRate.length - 1]! : null, unknown: arrived.length - points.length },
    recipients,
    biggest: [...arrived].sort((a, b) => totalPaidMinor(b) - totalPaidMinor(a) || b.sentOn.localeCompare(a.sentOn)).slice(0, BIGGEST_TRANSFERS),
    total: rows.length,
  };
}
