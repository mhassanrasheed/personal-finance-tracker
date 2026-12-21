import type { DashboardRepository, DashboardRow } from "../dashboard";
import type { TripRepository, TripRow } from "../trips";
import type { SharedSpending } from "./match";

/** The account name on spending that comes from Splitwise alone. */
export const SPLITWISE_ACCOUNT = "Splitwise";

/** Rows for the dashboard and budgets: your share of bills you paid, and of bills others paid. */
export function withSharedRows(rows: readonly DashboardRow[], shared: SharedSpending, from: string, to: string): DashboardRow[] {
  const adjusted = rows.map((r) => {
    const s = shared.payments.get(r.id);
    return s ? { ...r, shareMinor: s.shareMinor } : r;
  });
  const others = shared.othersPaid
    .filter((b) => b.date >= from && b.date <= to)
    .map(
      (b): DashboardRow => ({
        id: `splitwise-${b.id}`,
        localDate: b.date,
        amountMinor: -b.owedMinor,
        shareMinor: b.owedMinor,
        kind: "other",
        categoryId: b.category?.id ?? null,
        categoryName: b.category?.name ?? null,
        categorySlug: b.category?.slug ?? null,
        categoryIsSpending: true,
        description: b.description,
        account: SPLITWISE_ACCOUNT,
      }),
    );
  return [...adjusted, ...others];
}

/** The dashboard's rows with shared bills counted at your share. Everything that adds up spending reads through this. */
export function sharedDashboard<R extends Pick<DashboardRepository, "rowsBetween">>(repo: R, shared: SharedSpending): R {
  return Object.assign(Object.create(repo) as R, {
    rowsBetween: async (from: string, to: string) => withSharedRows(await repo.rowsBetween(from, to), shared, from, to),
  });
}

/** Trip rows with shared bills counted at your share. Bills others paid aren't trip payments, so they stay out. */
export function sharedTrips<R extends Pick<TripRepository, "rowsBetween">>(repo: R, shared: SharedSpending): R {
  return Object.assign(Object.create(repo) as R, {
    rowsBetween: async (from: string, to: string) =>
      (await repo.rowsBetween(from, to)).map((r): TripRow => {
        const s = shared.payments.get(r.id);
        return s ? { ...r, shareMinor: s.shareMinor } : r;
      }),
  });
}
