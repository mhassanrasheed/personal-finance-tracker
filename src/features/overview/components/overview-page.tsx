import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { formatMoney, PageHeader } from "@/components/ui";
import { type Dashboard, type Period, PERIODS, shiftPeriod } from "@/domain/dashboard";
import { loadOverview } from "../server/queries";
import { BiggestPayments } from "./biggest-payments";
import { CategoryBreakdown } from "./category-breakdown";
import { periodName, periodTitle } from "./labels";
import { SpendingTrend } from "./spending-trend";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const PERIOD_LABELS: Record<Period, string> = { day: "Day", week: "Week", month: "Month" };
const card = "rounded-2xl border border-zinc-200 p-4 dark:border-zinc-800";
const href = (period: Period, at?: string) => `/?period=${period}${at ? `&at=${at}` : ""}`;

function Comparison({ dashboard }: { dashboard: Dashboard }) {
  const { period, current, previous, previousSoFarMinor } = dashboard;
  const names = periodName(period);
  const base = previousSoFarMinor ?? previous.spentMinor;
  const diff = current.spentMinor - base;
  if (base === 0) return <p className="text-sm text-zinc-500">Nothing spent {previousSoFarMinor === null ? names.previous : `by this point ${names.previous}`}.</p>;
  const when = previousSoFarMinor === null ? `than ${names.previous}` : `than by this point ${names.previous}`;
  return (
    <p className="text-sm text-zinc-500">
      {diff === 0 ? "The same as" : `${formatMoney(Math.abs(diff))} ${diff > 0 ? "more" : "less"}`} {diff === 0 ? names.previous : when}
      {previousSoFarMinor !== null && ` (${formatMoney(previous.spentMinor)} in all)`}
    </p>
  );
}

function Stat({ label, minor, children }: { label: string; minor: number; children?: React.ReactNode }) {
  return (
    <div className={card}>
      <p className="text-sm text-zinc-500">{label}</p>
      <p className="mt-1 text-3xl font-semibold tabular-nums tracking-tight">{formatMoney(minor)}</p>
      {children && <div className="mt-1">{children}</div>}
    </div>
  );
}

/** The Overview: spending for a day, week or month, compared with the one before, by category and over time. */
export async function OverviewPage({ searchParams }: { searchParams: SearchParams }) {
  const { dashboard, today } = await loadOverview(await searchParams);
  const { period, current } = dashboard;
  const prevAt = shiftPeriod(current.start, period, -1);
  const nextAt = shiftPeriod(current.start, period, 1);
  const isCurrent = current.end >= today;

  return (
    <>
      <PageHeader title="Overview" description="Where your money goes, day by day. Moves between your own accounts and card repayments never count as spending." />

      {dashboard.toReview > 0 && (
        <Link
          href="/review"
          className="mb-4 flex items-center justify-between rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900 hover:border-amber-300 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
        >
          <span>
            {dashboard.toReview} transaction{dashboard.toReview === 1 ? "" : "s"} still need{dashboard.toReview === 1 ? "s" : ""} a category, so spending may be filed under Other.
          </span>
          <span className="font-medium">Review</span>
        </Link>
      )}

      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Period" className="inline-flex rounded-lg border border-zinc-200 p-0.5 text-sm dark:border-zinc-800">
          {PERIODS.map((p) => (
            <Link
              key={p}
              href={href(p)}
              aria-current={p === period ? "page" : undefined}
              className={`rounded-md px-3 py-1 ${p === period ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900" : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400"}`}
            >
              {PERIOD_LABELS[p]}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2 text-sm">
          <Link href={href(period, prevAt)} aria-label={`Previous ${period}`} className="rounded-md p-1 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800">
            <ChevronLeft className="size-4" />
          </Link>
          <h2 className="min-w-48 text-center font-medium">{periodTitle(period, current.start, current.end)}</h2>
          {isCurrent ? (
            <span className="p-1 text-zinc-300 dark:text-zinc-700" aria-hidden>
              <ChevronRight className="size-4" />
            </span>
          ) : (
            <Link href={href(period, nextAt)} aria-label={`Next ${period}`} className="rounded-md p-1 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800">
              <ChevronRight className="size-4" />
            </Link>
          )}
        </div>
      </div>

      <div className="mb-6 grid gap-3 md:grid-cols-3">
        <Stat label={isCurrent ? `Spent ${periodName(period).current}` : "Spent"} minor={current.spentMinor}>
          <Comparison dashboard={dashboard} />
        </Stat>
        <Stat label="Money in" minor={current.inMinor} />
        <Stat label="Sent home" minor={current.sentHomeMinor}>
          <Link href="/remittances" className="text-sm text-brand-600 hover:underline">
            Remittances
          </Link>
        </Stat>
      </div>

      <div className="grid gap-3 lg:grid-cols-5">
        <section className={`${card} lg:col-span-3`}>
          <h2 className="mb-4 text-sm font-medium">Spending, last {dashboard.trend.length} {period === "day" ? "days" : `${period}s`}</h2>
          <SpendingTrend period={period} trend={dashboard.trend} hrefFor={(start) => href(period, start)} />
        </section>
        <section className={`${card} lg:col-span-2`}>
          <h2 className="mb-4 text-sm font-medium">By category</h2>
          <CategoryBreakdown rows={dashboard.byCategory} month={current.start.slice(0, 7)} />
        </section>
        <section className={`${card} lg:col-span-5`}>
          <h2 className="mb-3 text-sm font-medium">Biggest payments</h2>
          <BiggestPayments rows={dashboard.biggest} />
        </section>
      </div>
    </>
  );
}
