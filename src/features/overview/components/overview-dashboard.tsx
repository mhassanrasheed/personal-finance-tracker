import Link from "next/link";
import { Card, formatMoney } from "@/components/ui";
import type { MonthBudgets } from "@/domain/budgets";
import type { Dashboard } from "@/domain/dashboard";
import { BudgetSummary } from "@/features/budgets";
import { BiggestPayments } from "./biggest-payments";
import { CategoryBreakdown } from "./category-breakdown";
import { periodName } from "./labels";
import { overviewHref, PeriodControls } from "./period-controls";
import { SpendingTrend } from "./spending-trend";

/** "£120.00 less than by this point last month", with last month's full total when this one is still running. */
function Comparison({ dashboard }: { dashboard: Dashboard }) {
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
    </p>
  );
}

function SideFigure({ label, minor, children }: { label: string; minor: number; children?: React.ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-muted">{label}</dt>
      <dd>
        <span className="mt-1 block text-xl font-medium">{formatMoney(minor)}</span>
        {children}
      </dd>
    </div>
  );
}

/** Everything on the Overview that follows the chosen period. `budgets` is null for a day or week. */
export function OverviewDashboard({ dashboard, budgets }: { dashboard: Dashboard; budgets: MonthBudgets | null }) {
  const { period, current, throughDay } = dashboard;
  const running = throughDay !== null;

  return (
    <>
      <PeriodControls period={period} start={current.start} end={current.end} running={running} />

      <Card className="sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-x-12 gap-y-6">
          <div>
            <p className="text-sm text-secondary">{running ? `Spent ${periodName(period, true).current}` : "Spent"}</p>
            <p className="mt-1 text-5xl leading-none font-medium tracking-tight">{formatMoney(current.spentMinor)}</p>
            <Comparison dashboard={dashboard} />
          </div>
          <dl className="grid w-full grid-cols-2 gap-x-8 border-t border-line pt-4 sm:w-auto sm:border-t-0 sm:pt-0">
            <SideFigure label="Money in" minor={current.inMinor} />
            <SideFigure label="Sent abroad" minor={current.sentAbroadMinor}>
              <Link href="/remittances" className="mt-1 inline-block text-sm text-accent hover:underline">
                Remittances
              </Link>
            </SideFigure>
          </dl>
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
