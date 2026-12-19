import Link from "next/link";
import { formatMoney } from "@/components/ui";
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
          const share = `${Math.round(c.share * 100)}%`;
          const budget = c.categoryId ? budgetOf.get(c.categoryId) : undefined;
          const content = (
            <>
              <span className="flex items-baseline gap-3">
                <span className="min-w-0 flex-1 truncate">{c.name}</span>
                <span className="w-10 shrink-0 text-right text-xs text-muted tabular-nums">{share}</span>
                <span className="min-w-20 shrink-0 text-right tabular-nums">{formatMoney(c.spentMinor)}</span>
              </span>
              <span className="mt-1 block h-1 rounded-full bg-raised">
                <span className="block h-full min-w-1 rounded-full bg-bar" style={{ width: `${c.share * 100}%` }} />
              </span>
              {budget && (
                <span className="mt-1.5 block">
                  <CompactBudgetStatus progress={budget} running={running} />
                </span>
              )}
            </>
          );
          return (
            <li key={c.categoryId ?? "none"}>
              {c.categoryId ? (
                <Link href={`/transactions?month=${month}&type=spending&category=${c.categoryId}`} className="block rounded-lg py-1.5 transition-colors hover:text-accent">
                  {content}
                </Link>
              ) : (
                <div className="py-1.5">{content}</div>
              )}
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
        {/* A ledger total: one rule above, two below. */}
        <div className="flex justify-between gap-3 border-t border-b-3 border-double border-t-ink border-b-ink py-2 font-medium [border-top-style:solid]">
          <dt>Total spent</dt>
          <dd className="tabular-nums">{formatMoney(totalMinor)}</dd>
        </div>
      </dl>
    </>
  );
}
