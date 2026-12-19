import { formatMoney, LedgerTotal, ShareRow } from "@/components/ui";
import type { MonthBudgets } from "@/domain/budgets";
import type { CategorySpend } from "@/domain/dashboard";
import { CompactBudgetStatus } from "@/features/budgets";

/**
 * Categories biggest first, each with a bar for its share of the spending, linking to its transactions, and the total.
 * A category with a budget also shows its limit and where it stands.
 */
export function CategoryBreakdown({
  rows,
  budgets,
  running,
  month,
  unlistedRefundsMinor,
  totalMinor,
}: {
  rows: CategorySpend[];
  budgets: MonthBudgets["budgeted"];
  /** Whether the period is still in progress. */
  running: boolean;
  month: string;
  unlistedRefundsMinor: number;
  totalMinor: number;
}) {
  if (rows.length === 0) return <p className="text-sm text-muted">No spending in this period</p>;
  const budgetOf = new Map(budgets.map((b) => [b.id, b]));
  return (
    <>
      <ul className="space-y-1 text-sm">
        {rows.map((c) => {
          const budget = c.categoryId ? budgetOf.get(c.categoryId) : undefined;
          return (
            <li key={c.categoryId ?? "none"}>
              <ShareRow
                label={c.name}
                share={c.share}
                minor={c.spentMinor}
                href={c.categoryId ? `/transactions?month=${month}&type=spending&category=${c.categoryId}` : undefined}
              >
                {budget && (
                  <span className="mt-1.5 block">
                    <CompactBudgetStatus progress={budget} running={running} />
                  </span>
                )}
              </ShareRow>
            </li>
          );
        })}
      </ul>
      <dl className="mt-3 text-sm">
        {unlistedRefundsMinor > 0 && (
          <div className="flex justify-between gap-3 py-2 text-secondary">
            <dt>Refunds in other categories</dt>
            <dd className="tabular-nums">{formatMoney(-unlistedRefundsMinor)}</dd>
          </div>
        )}
        <LedgerTotal label="Total spent" value={formatMoney(totalMinor)} />
      </dl>
    </>
  );
}
