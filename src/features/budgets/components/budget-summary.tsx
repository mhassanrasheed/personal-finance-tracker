import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { formatMoney } from "@/components/ui";
import { countStatuses, type MonthBudgets } from "@/domain/budgets";
import { BudgetBar } from "./budget-bar";
import { StatusLabel } from "./budget-status";

/** A month's budgets in a few words, for other pages: the total, and how many need a look. Links to the Budgets page. */
export function BudgetSummary({ budgets }: { budgets: MonthBudgets }) {
  const { total, budgeted, elapsed, throughDay, start } = budgets;
  if (!total) return null;
  const { over, near } = countStatuses(budgeted);
  const running = throughDay !== null;

  return (
    <Link href={`/budgets?month=${start.slice(0, 7)}`} className="group block rounded-lg text-sm">
      <span className="flex items-baseline justify-between gap-4">
        <span className="tabular-nums">
          <span className="font-medium">{formatMoney(total.spentMinor)}</span> <span className="text-muted">of {formatMoney(total.limitMinor)} budgeted</span>
        </span>
        <span className="flex shrink-0 items-center gap-1 text-accent group-hover:underline">
          Budgets <ChevronRight className="size-4" aria-hidden />
        </span>
      </span>
      <BudgetBar progress={total} elapsed={elapsed} className="my-3 h-2" />
      <span className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {over > 0 && <StatusLabel status="over">{over} over the limit</StatusLabel>}
        {near > 0 && <StatusLabel status="near">{near} {running ? "close to the limit or ahead of pace" : "close to the limit"}</StatusLabel>}
        {over + near === 0 && <StatusLabel status="under">{running ? "All on track" : "All within the limit"}</StatusLabel>}
      </span>
    </Link>
  );
}
