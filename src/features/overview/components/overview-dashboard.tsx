import Link from "next/link";
import { Card, formatMoney, LeadFigure, SideFigure, SideFigures } from "@/components/ui";
import type { MonthBudgets } from "@/domain/budgets";
import type { Dashboard } from "@/domain/dashboard";
import { BudgetSummary } from "@/features/budgets";
import { BiggestPayments } from "./biggest-payments";
import { CategoryBreakdown } from "./category-breakdown";
import { periodName } from "./labels";
import { overviewHref, PeriodControls } from "./period-controls";
import { SpendingTrend } from "./spending-trend";

/** "£120.00 less than by this point last month", with last month's full total when this one is still running. Says so when payments may be missing. */
function Comparison({ dashboard, incomplete }: { dashboard: Dashboard; incomplete: boolean }) {
  const { period, current, previous, previousSoFarMinor, throughDay } = dashboard;
  const before = periodName(period, throughDay !== null).previous;
  const when = previousSoFarMinor === null ? before : `by this point ${before}`;
  const base = previousSoFarMinor ?? previous.spentMinor;
  const diff = current.spentMinor - base;

  return (
    <p className="mt-2 text-sm text-muted">
      {base === 0 ? (
        `Nothing spent ${when}`
      ) : diff === 0 ? (
        `The same as ${when}`
      ) : (
        <>
          <span className="font-medium text-ink">
            {formatMoney(Math.abs(diff))} {diff > 0 ? "more" : "less"}
          </span>{" "}
          than {when}
        </>
      )}
      {previousSoFarMinor !== null && previous.spentMinor !== 0 && <span className="block">{formatMoney(previous.spentMinor)} in all {before}</span>}
      {incomplete && <span className="block">May be incomplete: some accounts have no data for part of this period</span>}
    </p>
  );
}

/** Everything on the Overview that follows the chosen period. `budgets` is null for a day or week; `incomplete` when an account lacks data for part of it. */
export function OverviewDashboard({ dashboard, budgets, incomplete }: { dashboard: Dashboard; budgets: MonthBudgets | null; incomplete: boolean }) {
  const { period, current, throughDay } = dashboard;
  const running = throughDay !== null;

  return (
    <>
      <PeriodControls period={period} start={current.start} end={current.end} running={running} />

      <Card className="sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-x-12 gap-y-6">
          <LeadFigure label={running ? `Spent ${periodName(period, true).current}` : "Spent"} minor={current.spentMinor}>
            <Comparison dashboard={dashboard} incomplete={incomplete} />
          </LeadFigure>
          <SideFigures>
            <SideFigure label="Money in" value={formatMoney(current.inMinor)}>
              <Link
                href={`/transactions?from=${current.start}&to=${current.end}&figure=income`}
                className="mt-1 block text-sm text-muted underline decoration-line-strong underline-offset-4 transition-colors hover:text-accent"
              >
                See what came in
              </Link>
            </SideFigure>
            <SideFigure label="Sent abroad" value={formatMoney(current.sentAbroadMinor)}>
              <Link href="/remittances" className="mt-1 inline-block text-sm text-accent hover:underline">
                Remittances
              </Link>
            </SideFigure>
          </SideFigures>
        </div>
        {budgets?.total && (
          <div className="mt-6 border-t border-line pt-5">
            <BudgetSummary budgets={budgets} />
          </div>
        )}
        <div className="mt-6 border-t border-line pt-5">
          <SpendingTrend period={period} trend={dashboard.trend} throughDay={throughDay} hrefFor={(start) => overviewHref(period, start)} />
        </div>
      </Card>

      <div className="mt-4 grid grid-cols-1 items-start gap-4 lg:grid-cols-5">
        <Card className="sm:p-6 lg:col-span-3">
          <div className="mb-3 flex items-baseline justify-between gap-4 text-sm">
            <h2 className="font-medium">By category</h2>
            {!budgets?.total && (
              <Link href="/budgets" className="text-secondary hover:text-ink hover:underline">
                {budgets ? "Set budgets" : "Budgets"}
              </Link>
            )}
          </div>
          <CategoryBreakdown
            rows={dashboard.byCategory}
            budgets={budgets?.budgeted ?? []}
            running={running}
            month={current.start.slice(0, 7)}
            unlistedRefundsMinor={dashboard.unlistedRefundsMinor}
            totalMinor={current.spentMinor}
          />
        </Card>
        <Card className="sm:p-6 lg:col-span-2">
          <h2 className="mb-4 text-sm font-medium">Biggest payments</h2>
          <BiggestPayments rows={dashboard.biggest} />
        </Card>
      </div>
    </>
  );
}
