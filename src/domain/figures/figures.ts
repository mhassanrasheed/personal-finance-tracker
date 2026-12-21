import { type DashboardRow, isMoneyIn, spendOf } from "../dashboard/spending";
import { REMITTANCE_PURPOSES, type RemittancePurpose } from "../model/values";
import { PURPOSE_CATEGORY, PURPOSE_LABELS } from "../remittances/remittance";
import { investedOf, sentHomeOf } from "../savings/savings";
import { REMITTANCE_KINDS } from "../transactions/kinds";

/**
 * A figure is what one total on a page counts, such as "income.other" or "spending.groceries". Pages add
 * rows up with `amountFor`, and the Transactions page lists the rows behind a figure with the same function,
 * so the list always adds up to the figure it was opened from.
 *
 * - income, income.salary, income.other, income.interest
 * - spending, spending.<top-level category slug> ("spending.uncategorised" for rows without one)
 * - sent-home, sent-home.<purpose>; loans-abroad
 * - invested
 */
export type Figure = string;

const PURPOSE_OF = new Map<string, RemittancePurpose>(Object.entries(PURPOSE_CATEGORY).map(([p, slug]) => [slug, p as RemittancePurpose]));
const UNCATEGORISED = "uncategorised";

export const INCOME_LINES = { salary: "Salary", other: "Other income", interest: "Interest" } as const;
export type IncomeLine = keyof typeof INCOME_LINES;

/** Which income line money in belongs to. */
export function incomeLineOf(r: Pick<DashboardRow, "kind" | "categoryLeafSlug">): IncomeLine {
  if (r.kind === "interest_earned") return "interest";
  if (r.categoryLeafSlug === "income.salary") return "salary";
  return "other";
}

/** The purpose money sent home was for, from its category. */
export const purposeOf = (r: Pick<DashboardRow, "categoryLeafSlug">): RemittancePurpose => PURPOSE_OF.get(r.categoryLeafSlug ?? "") ?? "other";

/** The spending category a row counts under. */
export const spendingKeyOf = (r: Pick<DashboardRow, "categorySlug">) => r.categorySlug ?? UNCATEGORISED;

const isLoanRow = (r: DashboardRow) => r.categorySlug === "loans" || r.categoryLeafSlug === PURPOSE_CATEGORY.loan;

/** Money sent abroad as a loan, which counts under loans rather than as sent home. */
export const loansAbroadOf = (r: DashboardRow) => (REMITTANCE_KINDS.has(r.kind) && isLoanRow(r) ? -r.amountMinor : 0);

const FIGURE = /^(income(\.(salary|other|interest))?|spending(\.[a-z0-9-]{1,60})?|sent-home(\.[a-z]{1,20})?|loans-abroad|invested)$/;

/** Whether a value from a URL names a figure. */
export function isFigure(v: unknown): v is Figure {
  if (typeof v !== "string" || !FIGURE.test(v)) return false;
  const [head, tail] = v.split(".", 2);
  return head !== "sent-home" || tail === undefined || (REMITTANCE_PURPOSES as readonly string[]).includes(tail);
}

/** How much a row adds to a figure; 0 when it isn't part of it. */
export function amountFor(figure: Figure, r: DashboardRow): number {
  const [head, tail] = figure.split(".", 2) as [string, string | undefined];
  switch (head) {
    case "income":
      return isMoneyIn(r) && (tail === undefined || incomeLineOf(r) === tail) ? r.amountMinor : 0;
    case "spending":
      return tail === undefined || spendingKeyOf(r) === tail ? spendOf(r) : 0;
    case "sent-home":
      return tail === undefined || purposeOf(r) === tail ? sentHomeOf(r) : 0;
    case "loans-abroad":
      return loansAbroadOf(r);
    case "invested":
      return investedOf(r);
    default:
      return 0;
  }
}

/** A figure's name, e.g. "Other income" or "Spending: Groceries". */
export function figureLabel(figure: Figure, rows: readonly DashboardRow[] = []): string {
  const [head, tail] = figure.split(".", 2) as [string, string | undefined];
  switch (head) {
    case "income":
      return tail ? INCOME_LINES[tail as IncomeLine] : "Income";
    case "spending": {
      if (!tail) return "Spending";
      const name = tail === UNCATEGORISED ? "Not categorised" : (rows.find((r) => r.categorySlug === tail)?.categoryName ?? tail);
      return `Spending: ${name}`;
    }
    case "sent-home":
      return tail ? `Sent home: ${PURPOSE_LABELS[tail as RemittancePurpose]}` : "Sent home";
    case "loans-abroad":
      return "Loans sent abroad";
    case "invested":
      return "Invested";
    default:
      return figure;
  }
}

export interface FigureRows {
  /** Ids of your own transactions that are part of the figure. */
  ids: string[];
  /** The figure: what those rows add up to, shared bills at your share. */
  totalMinor: number;
  /** Of the total, your share of bills someone else paid: on Shared bills, not among your transactions. */
  othersPaidMinor: number;
}

/** The rows behind a figure, and what they add up to. */
export function rowsFor(figure: Figure, rows: readonly DashboardRow[]): FigureRows {
  const out: FigureRows = { ids: [], totalMinor: 0, othersPaidMinor: 0 };
  for (const r of rows) {
    const v = amountFor(figure, r);
    if (v === 0) continue;
    out.totalMinor += v;
    if (r.id.startsWith("splitwise-")) out.othersPaidMinor += v;
    else out.ids.push(r.id);
  }
  return out;
}
