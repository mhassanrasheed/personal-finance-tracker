import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { type Period, PERIODS, shiftPeriod } from "@/domain/dashboard";
import { periodTitle } from "./labels";

const PERIOD_LABELS: Record<Period, string> = { day: "Day", week: "Week", month: "Month" };
const arrow = "flex size-10 items-center justify-center rounded-lg md:size-9";

/** The Overview's address for a period, and for a day in it when it isn't the current one. */
export const overviewHref = (period: Period, at?: string) => `/?period=${period}${at ? `&at=${at}` : ""}`;

/** Day, week or month, and arrows to step through them. Everything below follows this choice. */
export function PeriodControls({ period, start, end, running }: { period: Period; start: string; end: string; running: boolean }) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <div className="flex items-center gap-1">
        <Link href={overviewHref(period, shiftPeriod(start, period, -1))} aria-label={`Previous ${period}`} className={`${arrow} -ml-2 text-secondary hover:bg-raised hover:text-ink`}>
          <ChevronLeft className="size-4" aria-hidden />
        </Link>
        <h2 className="text-base font-medium">{periodTitle(period, start, end)}</h2>
        {running ? (
          <span className={`${arrow} text-line-strong`} aria-hidden>
            <ChevronRight className="size-4" />
          </span>
        ) : (
          <Link href={overviewHref(period, shiftPeriod(start, period, 1))} aria-label={`Next ${period}`} className={`${arrow} text-secondary hover:bg-raised hover:text-ink`}>
            <ChevronRight className="size-4" aria-hidden />
          </Link>
        )}
      </div>
      <nav aria-label="Period" className="inline-flex gap-0.5 rounded-lg border border-line bg-surface p-0.5 text-sm">
        {PERIODS.map((p) => (
          <Link
            key={p}
            href={overviewHref(p)}
            aria-current={p === period ? "page" : undefined}
            className={`flex h-9 items-center rounded-md px-4 transition-colors md:h-8 ${p === period ? "bg-raised font-medium text-ink" : "text-secondary hover:text-ink"}`}
          >
            {PERIOD_LABELS[p]}
          </Link>
        ))}
      </nav>
    </div>
  );
}
