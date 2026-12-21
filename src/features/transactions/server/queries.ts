import "server-only";
import { DrizzleDashboardRepository, DrizzleTransactionQueryRepository, getDb } from "@/data";
import { figureLabel, rowsFor } from "@/domain/figures";
import { todayUk } from "@/domain/importing";
import { sharedDashboard } from "@/domain/shared-spending";
import { monthRange, PAGE_SIZE, type TransactionFilter } from "@/domain/transactions";
import { requireSession } from "@/features/auth";
import { sharedSpending } from "@/features/shared-bills";

export interface FigureSummary {
  label: string;
  from: string | null;
  to: string | null;
  totalMinor: number;
  othersPaidMinor: number;
}

/**
 * The rows behind a figure from another page, counted by the same rules as that page (shared bills at
 * your share), so the list adds up to the figure.
 */
async function figureRows(filter: TransactionFilter & { figure: string }): Promise<{ ids: string[]; summary: FigureSummary }> {
  const month = filter.month ? monthRange(filter.month) : null;
  const latest = (a: string | undefined, b: string | undefined) => (a && b ? (a > b ? a : b) : (a ?? b));
  const earliest = (a: string | undefined, b: string | undefined) => (a && b ? (a < b ? a : b) : (a ?? b));
  const from = latest(filter.from, month?.from);
  const to = earliest(filter.to, month?.to);
  const shared = await sharedSpending();
  const rows = await sharedDashboard(new DrizzleDashboardRepository(getDb()), shared).rowsBetween(from ?? "1900-01-01", to ?? todayUk());
  const found = rowsFor(filter.figure, rows);
  return {
    ids: found.ids,
    summary: { label: figureLabel(filter.figure, rows), from: from ?? null, to: to ?? null, totalMinor: found.totalMinor, othersPaidMinor: found.othersPaidMinor },
  };
}

export async function loadTransactions(filter: TransactionFilter) {
  await requireSession();
  const repo = new DrizzleTransactionQueryRepository(getDb());
  const figure = filter.figure ? await figureRows({ ...filter, figure: filter.figure }) : null;
  const query = figure ? { ...filter, ids: figure.ids } : filter;
  const [page, accounts, categories, shared] = await Promise.all([
    repo.list(query, PAGE_SIZE, (filter.page - 1) * PAGE_SIZE),
    repo.accounts(),
    repo.categories(),
    sharedSpending(),
  ]);
  const items = page.items.map((t) => {
    const s = shared.payments.get(t.id);
    return s ? { ...t, shared: { shareMinor: s.shareMinor, billMinor: s.bill.costMinor, billCurrency: s.bill.currency } } : t;
  });
  return { ...page, items, accounts, categories, figure: figure?.summary ?? null, pageCount: Math.max(1, Math.ceil(page.total / PAGE_SIZE)) };
}
