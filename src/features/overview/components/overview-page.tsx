import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Card, formatMoney, PageHeader } from "@/components/ui";
import { type Dashboard, type Period, PERIODS, shiftPeriod } from "@/domain/dashboard";
import { loadOverview } from "../server/queries";
import { BiggestPayments } from "./biggest-payments";
import { CategoryBreakdown } from "./category-breakdown";
import { periodName, periodTitle } from "./labels";
import { SpendingTrend } from "./spending-trend";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const PERIOD_LABELS: Record<Period, string> = { day: "Day", week: "Week", month: "Month" };
const href = (period: Period, at?: string) => `/?period=${period}${at ? `&at=${at}` : ""}`;

function Comparison({ dashboard }: { dashboard: Dashboard }) {
  const { period, current, previous, previousSoFarMinor } = dashboard;
  const names = periodName(period);
  const base = previousSoFarMinor ?? previous.spentMinor;
  const diff = current.spentMinor - base;
  if (base === 0) return <p className="text-sm text-muted">Nothing spent {previousSoFarMinor === null ? names.previous : `by this point ${names.previous}`}.</p>;
  const when = previousSoFarMinor === null ? `than ${names.previous}` : `than by this point ${names.previous}`;
  return (
    <p className="text-sm text-muted">
      {diff === 0 ? "The same as" : `${formatMoney(Math.abs(diff))} ${diff > 0 ? "more" : "less"}`} {diff === 0 ? names.previous : when}
      {previousSoFarMinor !== null && ` (${formatMoney(previous.spentMinor)} in all)`}
    </p>
  );
}

function Stat({ label, minor, children }: { label: string; minor: number; children?: React.ReactNode }) {
  return (
    <Card>
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-1 text-3xl font-medium tabular-nums">{formatMoney(minor)}</p>
      {children && <div className="mt-1">{children}</div>}
    </Card>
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
          className="mb-4 flex items-center justify-between rounded-xl bg-warning-soft px-4 py-3 text-sm text-warning hover:underline"
        >
          <span>
            {dashboard.toReview} transaction{dashboard.toReview === 1 ? "" : "s"} still need{dashboard.toReview === 1 ? "s" : ""} a category, so spending may be filed under Other.
          </span>
          <span className="font-medium">Review</span>
        </Link>
      )}

      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Period" className="inline-flex rounded-lg border border-line p-0.5 text-sm">
          {PERIODS.map((p) => (
            <Link
              key={p}
              href={href(p)}
              aria-current={p === period ? "page" : undefined}
              className={`rounded-md px-3 py-1 ${p === period ? "bg-raised font-medium text-ink" : "text-secondary hover:text-ink"}`}
            >
              {PERIOD_LABELS[p]}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2 text-sm">
          <Link href={href(period, prevAt)} aria-label={`Previous ${period}`} className="rounded-lg p-2 text-muted hover:bg-raised hover:text-ink">
            <ChevronLeft className="size-4" />
          </Link>
          <h2 className="min-w-48 text-center font-medium">{periodTitle(period, current.start, current.end)}</h2>
          {isCurrent ? (
            <span className="p-2 text-line-strong" aria-hidden>
              <ChevronRight className="size-4" />
            </span>
          ) : (
            <Link href={href(period, nextAt)} aria-label={`Next ${period}`} className="rounded-lg p-2 text-muted hover:bg-raised hover:text-ink">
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
          <Link href="/remittances" className="text-sm text-accent hover:underline">
            Remittances
          </Link>
        </Stat>
      </div>

      <div className="grid gap-3 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <h2 className="mb-4 text-sm font-medium">Spending, last {dashboard.trend.length} {period === "day" ? "days" : `${period}s`}</h2>
          <SpendingTrend period={period} trend={dashboard.trend} hrefFor={(start) => href(period, start)} />
        </Card>
        <Card className="lg:col-span-2">
          <h2 className="mb-4 text-sm font-medium">By category</h2>
          <CategoryBreakdown rows={dashboard.byCategory} month={current.start.slice(0, 7)} />
        </Card>
        <Card className="lg:col-span-5">
          <h2 className="mb-3 text-sm font-medium">Biggest payments</h2>
          <BiggestPayments rows={dashboard.biggest} />
        </Card>
      </div>
    </>
  );
}
