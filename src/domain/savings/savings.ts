import { type DashboardRepository, type DashboardRow, isMoneyIn, spendOf } from "../dashboard";
import { INVESTING, INVESTMENT_WITHDRAWN, isInvestmentPlatform } from "../categorisation/built-in";
import { REMITTANCE_KINDS } from "../transactions/kinds";

/** How many months the savings page shows, the current one included. */
export const SAVINGS_MONTHS = 12;
/** With "count salary in the month it's for", income from this day of the month on counts towards the next month. */
export const SALARY_FROM_DAY = 25;

export interface SavingsMonth {
  /** "YYYY-MM" */
  month: string;
  incomeMinor: number;
  spentMinor: number;
  /** Money sent home: transfers abroad, fees included, but not loans. */
  sentHomeMinor: number;
  /** Income less spending and money sent home. */
  keptMinor: number;
  /** Paid into investments, less what came back out. Part of what you kept. */
  investedMinor: number;
  /** Moved into your pots and spaces, less what came back out. Part of what you kept. */
  intoPotsMinor: number;
  /** Kept less invested and moved into pots: what stayed in your accounts. */
  leftMinor: number;
  /** Kept as a share of income; null with no income. */
  rate: number | null;
  /** False for the month still running. */
  finished: boolean;
}

export interface SavingsTotals {
  months: number;
  incomeMinor: number;
  keptMinor: number;
  investedMinor: number;
  intoPotsMinor: number;
  /** Kept a month, on average. */
  avgKeptMinor: number;
  /** All kept over all income; null with no income. */
  rate: number | null;
}

export interface Savings {
  /** Oldest first, ending with the current month. Months before your history starts are left out. */
  months: SavingsMonth[];
  /** The month to lead with: this one once it has income, otherwise the last finished one. */
  lead: SavingsMonth | null;
  /** Finished months shown. */
  lastTwelve: SavingsTotals | null;
  /** This year so far, the current month included. */
  yearToDate: SavingsTotals | null;
  /** Finished months that kept the most and the least. */
  best: SavingsMonth | null;
  worst: SavingsMonth | null;
  /** Salary from the 25th counts towards the next month. */
  salaryNextMonth: boolean;
}

/** "YYYY-MM" n months on. */
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
}

/** A transfer abroad that is a loan to someone, not money for home. */
function isLoan(r: Pick<DashboardRow, "categorySlug" | "categoryLeafSlug">): boolean {
  return r.categorySlug === "loans" || r.categoryLeafSlug === "international-transfers.loans";
}

/** Money sent home by a row: transfers abroad, with their fees, that aren't loans. */
export function sentHomeOf(r: Pick<DashboardRow, "kind" | "amountMinor" | "categorySlug" | "categoryLeafSlug">): number {
  return REMITTANCE_KINDS.has(r.kind) && !isLoan(r) ? -r.amountMinor : 0;
}

/**
 * Money a row put into investments (or, negative, took out). Rows filed as investing, or paid to or from a
 * known investment platform and filed under savings and investments.
 */
export function investedOf(r: Pick<DashboardRow, "amountMinor" | "description" | "categorySlug" | "categoryLeafSlug">): number {
  const filed = r.categoryLeafSlug === INVESTING || r.categoryLeafSlug === INVESTMENT_WITHDRAWN;
  const platform = r.categorySlug === "savings-investments" && isInvestmentPlatform(r.description);
  return filed || platform ? -r.amountMinor : 0;
}

/**
 * Money a row moved into one of your pots or spaces (or, negative, took back out). Only moves that count as
 * nothing else: a pot payment filed as spending, income, money sent home or investing stays counted there.
 */
export function intoPotsOf(r: DashboardRow): number {
  if (!r.potId || spendOf(r) !== 0 || isMoneyIn(r) || sentHomeOf(r) !== 0 || investedOf(r) !== 0) return 0;
  return -r.amountMinor;
}

/** The month a row counts in. With `salaryNextMonth`, pay arriving from the 25th counts towards the next month. */
export function monthFor(r: Pick<DashboardRow, "localDate" | "kind" | "amountMinor" | "categoryIsSpending" | "categorySlug">, salaryNextMonth: boolean): string {
  const month = r.localDate.slice(0, 7);
  const isPay = r.kind === "income" && isMoneyIn(r);
  return salaryNextMonth && isPay && Number(r.localDate.slice(8)) >= SALARY_FROM_DAY ? addMonths(month, 1) : month;
}

const rateOf = (kept: number, income: number) => (income > 0 ? kept / income : null);

/**
 * What you kept each month: income less spending and money sent home. Income and spending are counted exactly
 * as on the Overview; loans, moves between your own accounts and card repayments never count. What you kept is
 * split into what went into investments and what was left in your accounts.
 */
export function monthlySavings(rows: readonly DashboardRow[], months: readonly string[], current: string, salaryNextMonth = false): SavingsMonth[] {
  const by = new Map(months.map((m) => [m, { month: m, incomeMinor: 0, spentMinor: 0, sentHomeMinor: 0, investedMinor: 0, intoPotsMinor: 0, seen: false }]));
  for (const r of rows) {
    const m = by.get(monthFor(r, salaryNextMonth));
    if (!m) continue;
    m.seen = true;
    if (isMoneyIn(r)) m.incomeMinor += r.amountMinor;
    m.spentMinor += spendOf(r);
    m.sentHomeMinor += sentHomeOf(r);
    m.investedMinor += investedOf(r);
    m.intoPotsMinor += intoPotsOf(r);
  }
  // Months before the first one with any transaction are before your history starts.
  const list = [...by.values()];
  const first = list.findIndex((m) => m.seen);
  return (first < 0 ? [] : list.slice(first)).map(({ seen: _, ...m }) => {
    const keptMinor = m.incomeMinor - m.spentMinor - m.sentHomeMinor;
    return { ...m, keptMinor, leftMinor: keptMinor - m.investedMinor - m.intoPotsMinor, rate: rateOf(keptMinor, m.incomeMinor), finished: m.month < current };
  });
}

function totals(months: readonly SavingsMonth[]): SavingsTotals | null {
  if (months.length === 0) return null;
  const incomeMinor = months.reduce((s, m) => s + m.incomeMinor, 0);
  const keptMinor = months.reduce((s, m) => s + m.keptMinor, 0);
  const investedMinor = months.reduce((s, m) => s + m.investedMinor, 0);
  const intoPotsMinor = months.reduce((s, m) => s + m.intoPotsMinor, 0);
  return { months: months.length, incomeMinor, keptMinor, investedMinor, intoPotsMinor, avgKeptMinor: Math.round(keptMinor / months.length), rate: rateOf(keptMinor, incomeMinor) };
}

export function summariseSavings(months: SavingsMonth[], current: string, salaryNextMonth = false): Savings {
  const finished = months.filter((m) => m.finished);
  const now = months.find((m) => m.month === current);
  const byKept = [...finished].sort((a, b) => b.keptMinor - a.keptMinor || a.month.localeCompare(b.month));
  return {
    months,
    lead: now && now.incomeMinor > 0 ? now : (finished.at(-1) ?? now ?? null),
    lastTwelve: totals(finished),
    yearToDate: totals(months.filter((m) => m.month.startsWith(current.slice(0, 4)))),
    best: byKept[0] ?? null,
    worst: byKept.length > 1 ? byKept.at(-1)! : null,
    salaryNextMonth,
  };
}

/**
 * The last 12 months of savings up to today. Reads one month earlier too, so pay that arrived at the end of it
 * can count towards the first month shown.
 */
export async function loadSavings(repo: Pick<DashboardRepository, "rowsBetween">, today: string, salaryNextMonth = false): Promise<Savings> {
  const current = today.slice(0, 7);
  const first = addMonths(current, -(SAVINGS_MONTHS - 1));
  const rows = await repo.rowsBetween(`${addMonths(first, -1)}-01`, today);
  const months = Array.from({ length: SAVINGS_MONTHS }, (_, i) => addMonths(first, i));
  return summariseSavings(monthlySavings(rows, months, current, salaryNextMonth), current, salaryNextMonth);
}
