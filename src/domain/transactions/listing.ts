import type { FiledBy } from "../categorisation/explain";
import { isFigure } from "../figures/figures";
import type { TxKind } from "../model/values";
import { isKindGroup, type KindGroup } from "./kinds";

export const PAGE_SIZE = 50;

/** What the Transactions page can filter by. Everything is optional. */
export interface TransactionFilter {
  search?: string;
  accountId?: string;
  /** "YYYY-MM" */
  month?: string;
  /** "YYYY-MM-DD", inclusive: a range of days, such as a tax year. */
  from?: string;
  to?: string;
  /** Only the rows behind a figure on another page, e.g. "income.other" (see domain/figures). */
  figure?: string;
  /** Set by the server from `figure`, never from the URL: the ids of those rows. */
  ids?: readonly string[];
  direction?: "in" | "out";
  /** A group of kinds, e.g. "spending" or "moving" (transfers and repayments). */
  type?: KindGroup;
  /** A category; a parent category also matches its children. */
  categoryId?: string;
  /** Only payments filed by this rule. */
  ruleId?: string;
  sort?: TransactionSort;
  page: number;
}

/** "date" (newest first, the default), "category" (A to Z, then newest), "amount" (biggest first). */
export const TRANSACTION_SORTS = { date: "Newest first", category: "Category", amount: "Biggest amount" } as const;
export type TransactionSort = keyof typeof TRANSACTION_SORTS;
const isSort = (v: unknown): v is TransactionSort => typeof v === "string" && Object.hasOwn(TRANSACTION_SORTS, v);

export interface TransactionListItem {
  id: string;
  localDate: string;
  description: string;
  counterparty: string | null;
  amountMinor: number;
  currency: string;
  originalAmountMinor: number | null;
  originalCurrency: string | null;
  accountName: string;
  categoryName: string | null;
  categoryId: string | null;
  providerCategory: string | null;
  kind: TxKind;
  needsReview: boolean;
  filedBy: FiledBy;
  note: string | null;
  /** For a transfer linked to its other side: that side's account. */
  linkedAccountName: string | null;
  /** A bill split on Splitwise that this payment paid: only `shareMinor` of it is your spending. */
  shared?: { shareMinor: number; billMinor: number; billCurrency: string };
}

/** All of a day's matching rows, including any on another page. */
export interface DayTotal {
  /** "YYYY-MM-DD" */
  day: string;
  /** Signed: money in less money out. */
  totalMinor: number;
  count: number;
}

export interface TransactionPage {
  items: TransactionListItem[];
  /** One for each day on this page when sorted by date, otherwise empty. */
  days: DayTotal[];
  total: number;
  /** Sum of money in and money out across all matching rows, not just this page. */
  totalInMinor: number;
  totalOutMinor: number;
}

export interface AccountOption {
  id: string;
  name: string;
}

/** A category in the filter, labelled with its parent, e.g. "Transport › Taxi". */
export interface CategoryFilterOption {
  id: string;
  label: string;
}

export interface DayGroup<T = TransactionListItem> extends DayTotal {
  items: T[];
}

/** Puts a page's rows under their days, keeping the order. `count` can be more than the rows listed, as a day may run over two pages. */
export function groupByDay<T extends { localDate: string }>(items: readonly T[], days: readonly DayTotal[]): DayGroup<T>[] {
  const groups = new Map(days.map((d) => [d.day, { ...d, items: [] as T[] }]));
  const order: DayGroup<T>[] = [];
  for (const t of items) {
    const group = groups.get(t.localDate);
    if (!group) continue;
    if (group.items.length === 0) order.push(group);
    group.items.push(t);
  }
  return order;
}

/** Whether anything narrows the list down (sorting doesn't). */
export const isFiltered = (f: TransactionFilter): boolean =>
  Boolean(f.search || f.accountId || f.month || f.from || f.to || f.figure || f.direction || f.type || f.categoryId || f.ruleId);

/** Port: read model for the transaction list. Implemented in src/data/repositories. */
export interface TransactionQueryRepository {
  list(filter: TransactionFilter, limit: number, offset: number): Promise<TransactionPage>;
  accounts(): Promise<AccountOption[]>;
  categories(): Promise<CategoryFilterOption[]>;
  /** Writes your note on a payment; null removes it. False when there is no such payment. */
  saveNote(transactionId: string, note: string | null): Promise<boolean>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

type Params = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/**
 * Turns URL query parameters into a safe filter. Anything malformed is dropped rather than
 * passed to the database, so a hand-edited URL can't cause an error.
 */
export function parseTransactionFilter(params: Params): TransactionFilter {
  const search = first(params.q)?.trim().slice(0, 100);
  const accountId = first(params.account);
  const month = first(params.month);
  const from = first(params.from);
  const to = first(params.to);
  const figure = first(params.figure);
  const direction = first(params.direction);
  const type = first(params.type);
  const categoryId = first(params.category);
  const ruleId = first(params.rule);
  const sort = first(params.sort);
  const page = Number.parseInt(first(params.page) ?? "1", 10);
  return {
    ...(search && { search }),
    ...(accountId && UUID.test(accountId) && { accountId }),
    ...(month && MONTH.test(month) && { month }),
    ...(from && DAY.test(from) && { from }),
    ...(to && DAY.test(to) && { to }),
    ...(isFigure(figure) && { figure }),
    ...((direction === "in" || direction === "out") && { direction }),
    ...(isKindGroup(type) && { type }),
    ...(categoryId && UUID.test(categoryId) && { categoryId }),
    ...(ruleId && UUID.test(ruleId) && { ruleId }),
    ...(isSort(sort) && sort !== "date" && { sort }),
    page: Number.isFinite(page) && page >= 1 && page <= 100_000 ? page : 1,
  };
}

/** Query string for a filter, e.g. for pagination links. Leaves out empty values. */
export function filterToQuery(filter: TransactionFilter, overrides: Partial<TransactionFilter> = {}): string {
  const f = { ...filter, ...overrides };
  const p = new URLSearchParams();
  if (f.search) p.set("q", f.search);
  if (f.accountId) p.set("account", f.accountId);
  if (f.month) p.set("month", f.month);
  if (f.from) p.set("from", f.from);
  if (f.to) p.set("to", f.to);
  if (f.figure) p.set("figure", f.figure);
  if (f.direction) p.set("direction", f.direction);
  if (f.type) p.set("type", f.type);
  if (f.categoryId) p.set("category", f.categoryId);
  if (f.ruleId) p.set("rule", f.ruleId);
  if (f.sort && f.sort !== "date") p.set("sort", f.sort);
  if (f.page > 1) p.set("page", String(f.page));
  const s = p.toString();
  return s ? `?${s}` : "";
}

/** First and last day of a "YYYY-MM" month, as "YYYY-MM-DD". */
export function monthRange(month: string): { from: string; to: string } {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, "0")}` };
}
