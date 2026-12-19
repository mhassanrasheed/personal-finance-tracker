import { addDays, type DashboardRepository, periodEnd, periodStart, spendOf } from "../dashboard";
import { parseMoneyToMinor } from "../importing";

/** A top-level spending category and its monthly limit, if it has one. The limit applies to every month. */
export interface BudgetCategory {
  id: string;
  name: string;
  limitMinor: number | null;
}

/** Port: stores the monthly limits. Implemented in src/data/budgets. */
export interface BudgetRepository {
  /** Every top-level spending category in use, in the usual order. */
  categories(): Promise<BudgetCategory[]>;
  /** Sets or replaces a category's limit. False when it isn't a top-level spending category. */
  setLimit(categoryId: string, limitMinor: number): Promise<boolean>;
  removeLimit(categoryId: string): Promise<void>;
}

/** From this share of the limit on, a budget is "near". */
export const NEAR_SHARE = 0.8;
/**
 * How far past an even pace spending may get, as a share of the limit, before it counts as ahead.
 * Without it one shop on the 1st would always be flagged.
 */
export const PACE_MARGIN = 0.1;

export type BudgetStatus = "under" | "near" | "over";

export interface BudgetProgress {
  limitMinor: number;
  /** Spending less refunds, so it can be below zero. */
  spentMinor: number;
  /** Below zero once over the limit. */
  remainingMinor: number;
  /** Share of the limit used: 0 and up, past 1 when over. */
  share: number;
  /** Month in progress only: the limit spread evenly, up to and including today. */
  expectedMinor: number | null;
  /** How much more than expected is spent, once that is past the margin; otherwise 0. */
  aheadMinor: number;
  status: BudgetStatus;
}

/** `elapsed` is the share of the month gone by, or null when the month is over. */
export function progressOf(limitMinor: number, spentMinor: number, elapsed: number | null): BudgetProgress {
  const share = Math.max(0, spentMinor) / limitMinor;
  const expectedMinor = elapsed === null ? null : Math.round(limitMinor * elapsed);
  const ahead = expectedMinor === null ? 0 : spentMinor - expectedMinor;
  const aheadMinor = ahead > limitMinor * PACE_MARGIN ? ahead : 0;
  const status: BudgetStatus = spentMinor > limitMinor ? "over" : share >= NEAR_SHARE || aheadMinor > 0 ? "near" : "under";
  return { limitMinor, spentMinor, remainingMinor: limitMinor - spentMinor, share, expectedMinor, aheadMinor, status };
}

export interface MonthBudgets {
  /** First and last day of the month, "YYYY-MM-DD". */
  start: string;
  end: string;
  /** Today while the month is in progress, otherwise null. */
  throughDay: string | null;
  /** Share of the month gone by, today included; null when it is over. */
  elapsed: number | null;
  /** All the budgets together, or null when there are none. */
  total: BudgetProgress | null;
  /** Most used first. */
  budgeted: (BudgetProgress & { id: string; name: string })[];
  /** Categories without a limit, most spent first. */
  unbudgeted: { id: string; name: string; spentMinor: number }[];
  /** Spending not filed under any category. */
  uncategorisedMinor: number;
  /** Everything spent outside the budgets: unbudgeted categories and uncategorised spending. */
  notBudgetedMinor: number;
}

/** How many budgets have each status. */
export function countStatuses(budgets: readonly Pick<BudgetProgress, "status">[]): Record<BudgetStatus, number> {
  const counts = { under: 0, near: 0, over: 0 };
  for (const b of budgets) counts[b.status] += 1;
  return counts;
}

/** Days from one day to another, both included. */
function daysBetween(from: string, to: string): number {
  let n = 1;
  for (let d = from; d < to; d = addDays(d, 1)) n += 1;
  return n;
}

/**
 * Each budget against what was spent in the month containing `at` (today if not given), never looking past today.
 * Spending is counted the same way as on the Overview.
 */
export async function loadBudgets(
  budgets: BudgetRepository,
  spending: Pick<DashboardRepository, "rowsBetween">,
  today: string,
  at: string = today,
): Promise<MonthBudgets> {
  const start = periodStart(at > today ? today : at, "month");
  const end = periodEnd(start, "month");
  const throughDay = end >= today ? today : null;
  const [categories, rows] = await Promise.all([budgets.categories(), spending.rowsBetween(start, throughDay ?? end)]);

  const spent = new Map<string | null, number>();
  let spentMinor = 0;
  for (const r of rows) {
    const s = spendOf(r);
    spentMinor += s;
    spent.set(r.categoryId, (spent.get(r.categoryId) ?? 0) + s);
  }

  const elapsed = throughDay === null ? null : daysBetween(start, throughDay) / daysBetween(start, end);
  const budgeted: MonthBudgets["budgeted"] = [];
  const unbudgeted: MonthBudgets["unbudgeted"] = [];
  for (const { id, name, limitMinor } of categories) {
    const s = spent.get(id) ?? 0;
    if (limitMinor === null) unbudgeted.push({ id, name, spentMinor: s });
    else budgeted.push({ id, name, ...progressOf(limitMinor, s, elapsed) });
  }
  // Sorting keeps the usual order for ties.
  budgeted.sort((a, b) => b.share - a.share);
  unbudgeted.sort((a, b) => b.spentMinor - a.spentMinor);

  const sum = (f: (b: BudgetProgress) => number) => budgeted.reduce((t, b) => t + f(b), 0);
  const inBudgets = sum((b) => b.spentMinor);
  return {
    start,
    end,
    throughDay,
    elapsed,
    total: budgeted.length > 0 ? progressOf(sum((b) => b.limitMinor), inBudgets, elapsed) : null,
    budgeted,
    unbudgeted,
    uncategorisedMinor: spent.get(null) ?? 0,
    notBudgetedMinor: spentMinor - inBudgets,
  };
}

/** A problem with what was typed, with a message to show. */
export class BudgetInputError extends Error {
  override name = "BudgetInputError";
}

/** £1,000,000 a month: anything above is a typing mistake. */
export const MAX_LIMIT_MINOR = 100_000_000;

/** Reads a limit typed in pounds. Throws BudgetInputError when it isn't an amount above zero. */
export function parseLimit(input: unknown): number {
  const minor = typeof input === "string" ? parseMoneyToMinor(input) : null;
  if (minor === null || minor <= 0) throw new BudgetInputError("Enter an amount above zero, for example 350.");
  if (minor > MAX_LIMIT_MINOR) throw new BudgetInputError("That limit is too high. The most is £1,000,000 a month.");
  return minor;
}

/** Sets or changes a category's monthly limit, typed in pounds. */
export async function setBudget(repo: BudgetRepository, categoryId: string, limit: unknown): Promise<void> {
  if (!(await repo.setLimit(categoryId, parseLimit(limit)))) throw new BudgetInputError("That category can't have a budget.");
}

export const removeBudget = (repo: BudgetRepository, categoryId: string): Promise<void> => repo.removeLimit(categoryId);
