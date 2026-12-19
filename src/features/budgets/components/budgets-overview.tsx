import Link from "next/link";
import { Card, EmptyState, formatMoney, PeriodStepper } from "@/components/ui";
import type { MonthBudgets } from "@/domain/budgets";
import { shiftPeriod } from "@/domain/dashboard";
import { BudgetBar, PaceMark } from "./budget-bar";
import { BudgetStatus } from "./budget-status";
import { monthTitle, shortDay } from "./labels";
import { LimitForm } from "./limit-form";

const monthHref = (start: string, by: number) => `/budgets?month=${shiftPeriod(start, "month", by).slice(0, 7)}`;

function SideFigure({ label, minor }: { label: string; minor: number }) {
  return (
    <div>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="mt-1 text-xl font-medium">{formatMoney(minor)}</dd>
    </div>
  );
}

/** All the budgets together. */
function Total({ budgets, total }: { budgets: MonthBudgets; total: NonNullable<MonthBudgets["total"]> }) {
  const { throughDay, elapsed } = budgets;
  const running = throughDay !== null;
  const over = total.remainingMinor < 0;
  return (
    <Card className="sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-x-12 gap-y-6">
        <div>
          <p className="text-sm text-secondary">{running ? "Spent from your budgets so far" : "Spent from your budgets"}</p>
          <p className="mt-1 text-5xl leading-none font-medium tracking-tight">{formatMoney(total.spentMinor)}</p>
          <p className="mt-2 text-sm text-muted">of {formatMoney(total.limitMinor)} budgeted</p>
        </div>
        <dl className="grid w-full grid-cols-2 gap-x-8 border-t border-line pt-4 sm:w-auto sm:border-t-0 sm:pt-0">
          <SideFigure label={over ? "Over budget" : "Left"} minor={Math.abs(total.remainingMinor)} />
          <SideFigure label="Not budgeted" minor={budgets.notBudgetedMinor} />
        </dl>
      </div>
      <BudgetBar progress={total} elapsed={elapsed} className="mt-6 mb-3 h-3" />
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <BudgetStatus progress={total} running={running} />
        {throughDay && elapsed !== null && elapsed < 1 && (
          <p className="flex items-center gap-2 text-xs text-muted">
            <PaceMark className="ml-1 h-3" />
            Even pace by {shortDay(throughDay)}
          </p>
        )}
      </div>
    </Card>
  );
}

/** Everything on the Budgets page for one month. */
export function BudgetsOverview({ budgets }: { budgets: MonthBudgets }) {
  const { start, throughDay, elapsed, total, budgeted, unbudgeted, uncategorisedMinor } = budgets;
  const running = throughDay !== null;
  const transactions = (categoryId: string) => `/transactions?month=${start.slice(0, 7)}&type=spending&category=${categoryId}`;

  return (
    <>
      <div className="mb-4">
        <PeriodStepper title={monthTitle(start)} unit="month" previousHref={monthHref(start, -1)} nextHref={running ? undefined : monthHref(start, 1)} />
      </div>

      {total ? <Total budgets={budgets} total={total} /> : <EmptyState>No budgets yet. Set a monthly limit for a category below to start.</EmptyState>}

      <div className="mt-4 grid grid-cols-1 items-start gap-4 lg:grid-cols-5">
        {budgeted.length > 0 && (
          <Card className="sm:p-6 lg:col-span-3">
            <h2 className="text-sm font-medium">Your budgets</h2>
            <ul className="divide-y divide-line">
              {budgeted.map((b) => (
                <li key={b.id} className="py-5 last:pb-0">
                  <LimitForm categoryId={b.id} name={b.name} limitMinor={b.limitMinor}>
                    <Link href={transactions(b.id)} className="block truncate text-sm font-medium hover:text-accent hover:underline">
                      {b.name}
                    </Link>
                    <p className="mt-0.5 text-sm text-muted tabular-nums">
                      <span className="text-ink">{formatMoney(b.spentMinor)}</span> of {formatMoney(b.limitMinor)}
                    </p>
                  </LimitForm>
                  <BudgetBar progress={b} elapsed={elapsed} className="my-3 h-2" />
                  <BudgetStatus progress={b} running={running} />
                </li>
              ))}
            </ul>
          </Card>
        )}

        {(unbudgeted.length > 0 || uncategorisedMinor !== 0) && (
          <Card className={`sm:p-6 ${budgeted.length > 0 ? "lg:col-span-2" : "lg:col-span-5"}`}>
            <h2 className="text-sm font-medium">No budget</h2>
            <p className="mt-1 text-xs text-muted">{running ? "Spent so far this month" : `Spent in ${monthTitle(start)}`}</p>
            <ul className="mt-2 divide-y divide-line">
              {uncategorisedMinor !== 0 && (
                <li className="py-3 text-sm">
                  <p>Not categorised</p>
                  <p className="text-muted tabular-nums">{formatMoney(uncategorisedMinor)}</p>
                </li>
              )}
              {unbudgeted.map((c) => (
                <li key={c.id} className="py-3 last:pb-0">
                  <LimitForm categoryId={c.id} name={c.name} limitMinor={null}>
                    <Link href={transactions(c.id)} className="block truncate text-sm hover:text-accent hover:underline">
                      {c.name}
                    </Link>
                    <p className="text-sm text-muted tabular-nums">{formatMoney(c.spentMinor)}</p>
                  </LimitForm>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </>
  );
}
