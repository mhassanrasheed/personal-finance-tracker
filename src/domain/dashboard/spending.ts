import type { TxKind } from "../model/values";
import { INCOME_KINDS, NEUTRAL_KINDS, REMITTANCE_KINDS, SPENDING_KINDS, SPENDING_OFFSET_KINDS } from "../transactions/kinds";

/** How the dashboard groups days. Weeks start on Monday. */
export const PERIODS = ["day", "week", "month"] as const;
export type Period = (typeof PERIODS)[number];
export const isPeriod = (v: unknown): v is Period => (PERIODS as readonly unknown[]).includes(v);

/** How many periods the trend shows, current one included. */
export const TREND_LENGTH: Record<Period, number> = { day: 14, week: 12, month: 12 };

/** A transaction as the dashboard sees it, filed under its top-level category. */
export interface DashboardRow {
  id: string;
  /** "YYYY-MM-DD" (UK day). */
  localDate: string;
  /** Signed: money out is negative. */
  amountMinor: number;
  kind: TxKind;
  categoryId: string | null;
  categoryName: string | null;
  /** The top-level category's slug, e.g. "income" or "loans". */
  categorySlug: string | null;
  /** The category's own slug, e.g. "international-transfers.loans". */
  categoryLeafSlug?: string | null;
  /** false for transfers, savings, repayments...: never spending, whatever the kind. */
  categoryIsSpending: boolean | null;
  /** Set on a move into or out of one of your pots or spaces: which one. */
  potId?: string | null;
  description: string;
  account: string;
  /** Set when only part of the payment was yours, e.g. a bill you paid for friends: what counts as your spending. */
  shareMinor?: number;
}

/** Port: reads transactions for the dashboard. Implemented in src/data/dashboard. */
export interface DashboardRepository {
  /** Booked and pending rows (not reversed or replaced) between two days, inclusive. */
  rowsBetween(from: string, to: string): Promise<DashboardRow[]>;
  /** Transactions still flagged for review. */
  reviewCount(): Promise<number>;
}

/** How many of the period's biggest payments the dashboard lists. */
export const BIGGEST_SHOWN = 5;

export interface PeriodTotals {
  /** First and last day, "YYYY-MM-DD". */
  start: string;
  end: string;
  /** Spending less refunds. */
  spentMinor: number;
  /** Income and interest earned. */
  inMinor: number;
  /** Sent abroad (LemFi), less what came back in the period. */
  sentAbroadMinor: number;
}

export interface CategorySpend {
  categoryId: string | null;
  name: string;
  spentMinor: number;
  /** Share of the period's spending, 0 to 1. */
  share: number;
}

export interface Dashboard {
  period: Period;
  current: PeriodTotals;
  previous: PeriodTotals;
  /**
   * When the current period is still running: spending in the previous period up to the same point
   * (e.g. 1 to 19 November when today is 19 December), so the comparison is fair. Otherwise null.
   */
  previousSoFarMinor: number | null;
  /** The last day counted (today) while the current period is still running, otherwise null. */
  throughDay: string | null;
  /** Oldest first, ending with the current period. */
  trend: PeriodTotals[];
  /** The current period's spending by category, biggest first. */
  byCategory: CategorySpend[];
  /** Refunds in categories that came out at zero or less, so not listed: the listed categories less this is the total spent. */
  unlistedRefundsMinor: number;
  /** The current period's biggest payments. */
  biggest: { id: string; localDate: string; spentMinor: number; description: string; account: string; category: string | null }[];
  toReview: number;
}

const DAY_MS = 86_400_000;
const toNum = (d: string) => Date.parse(`${d}T00:00:00Z`) / DAY_MS;
const toDay = (n: number) => new Date(n * DAY_MS).toISOString().slice(0, 10);
export const addDays = (d: string, n: number) => toDay(toNum(d) + n);

/** First day of the period containing a day. */
export function periodStart(day: string, period: Period): string {
  if (period === "day") return day;
  if (period === "month") return `${day.slice(0, 7)}-01`;
  const weekday = (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7; // Monday = 0
  return addDays(day, -weekday);
}

/** The start of the period `n` periods after (or before, if negative) the one starting on `start`. */
export function shiftPeriod(start: string, period: Period, n: number): string {
  if (period === "day") return addDays(start, n);
  if (period === "week") return addDays(start, 7 * n);
  const [y, m] = start.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 10);
}

export const periodEnd = (start: string, period: Period) => addDays(shiftPeriod(start, period, 1), -1);

/** What a row adds to spending: purchases count (only your share of a shared bill), refunds take away; anything else is 0. */
export function spendOf(r: Pick<DashboardRow, "kind" | "amountMinor" | "categoryIsSpending" | "shareMinor">): number {
  if (r.categoryIsSpending === false) return 0;
  if (r.shareMinor !== undefined) return r.shareMinor;
  if (SPENDING_KINDS.has(r.kind) || SPENDING_OFFSET_KINDS.has(r.kind)) return -r.amountMinor;
  return 0;
}

/**
 * Money in: income and interest, but not money filed under a category that isn't income
 * (a friend paying back a loan, a transfer between your accounts).
 */
export function isMoneyIn(r: Pick<DashboardRow, "kind" | "amountMinor" | "categoryIsSpending" | "categorySlug">): boolean {
  if (!INCOME_KINDS.has(r.kind) || r.amountMinor <= 0) return false;
  return !(r.categoryIsSpending === false && r.categorySlug !== null && r.categorySlug !== "income");
}

/**
 * Money a row sent abroad, loans and fees included. Negative for money that came back: a refund from the transfer
 * service, or money in you filed under money sent abroad whatever the bank called it.
 */
export function sentAbroadOf(r: Pick<DashboardRow, "kind" | "amountMinor" | "categorySlug">): number {
  const cameBack = r.amountMinor > 0 && r.categorySlug === "international-transfers" && !NEUTRAL_KINDS.has(r.kind);
  return REMITTANCE_KINDS.has(r.kind) || cameBack ? -r.amountMinor : 0;
}

function totalsFor(rows: readonly DashboardRow[], start: string, end: string): PeriodTotals {
  const t: PeriodTotals = { start, end, spentMinor: 0, inMinor: 0, sentAbroadMinor: 0 };
  for (const r of rows) {
    if (r.localDate < start || r.localDate > end) continue;
    t.spentMinor += spendOf(r);
    if (isMoneyIn(r)) t.inMinor += r.amountMinor;
    t.sentAbroadMinor += sentAbroadOf(r);
  }
  return t;
}

/**
 * Builds the dashboard for the period containing `at` (today if not given), never looking past today.
 * One read covers the whole trend.
 */
export async function loadDashboard(repo: DashboardRepository, period: Period, today: string, at: string = today): Promise<Dashboard> {
  const currentStart = periodStart(at > today ? today : at, period);
  const firstStart = shiftPeriod(currentStart, period, -(TREND_LENGTH[period] - 1));
  const currentEnd = periodEnd(currentStart, period);
  const [rows, toReview] = await Promise.all([repo.rowsBetween(firstStart, currentEnd < today ? currentEnd : today), repo.reviewCount()]);

  const trend: PeriodTotals[] = [];
  for (let i = 0; i < TREND_LENGTH[period]; i++) {
    const start = shiftPeriod(firstStart, period, i);
    trend.push(totalsFor(rows, start, periodEnd(start, period)));
  }
  const current = trend[trend.length - 1]!;
  const previous = trend[trend.length - 2]!;

  const throughDay = currentStart <= today && currentEnd >= today ? today : null;

  // A period still running is compared with the same number of days of the one before.
  let previousSoFarMinor: number | null = null;
  if (period !== "day" && currentEnd > today && currentStart <= today) {
    const elapsed = toNum(today) - toNum(currentStart);
    const cut = addDays(previous.start, elapsed);
    previousSoFarMinor = totalsFor(rows, previous.start, cut < previous.end ? cut : previous.end).spentMinor;
  }

  const byId = new Map<string, CategorySpend>();
  for (const r of rows) {
    if (r.localDate < current.start || r.localDate > current.end) continue;
    const spend = spendOf(r);
    if (spend === 0) continue;
    const key = r.categoryId ?? "";
    const c = byId.get(key) ?? { categoryId: r.categoryId, name: r.categoryName ?? "Not categorised", spentMinor: 0, share: 0 };
    c.spentMinor += spend;
    byId.set(key, c);
  }
  const positive = [...byId.values()].filter((c) => c.spentMinor > 0);
  const total = positive.reduce((s, c) => s + c.spentMinor, 0);
  const unlistedRefundsMinor = total - current.spentMinor;
  const byCategory = positive.map((c) => ({ ...c, share: total > 0 ? c.spentMinor / total : 0 })).sort((a, b) => b.spentMinor - a.spentMinor);

  const biggest = rows
    .filter((r) => r.localDate >= current.start && r.localDate <= current.end && spendOf(r) > 0)
    .sort((a, b) => spendOf(b) - spendOf(a) || b.localDate.localeCompare(a.localDate))
    .slice(0, BIGGEST_SHOWN)
    .map((r) => ({ id: r.id, localDate: r.localDate, spentMinor: spendOf(r), description: r.description, account: r.account, category: r.categoryName }));

  return { period, current, previous, previousSoFarMinor, throughDay, trend, byCategory, unlistedRefundsMinor, biggest, toReview };
}
