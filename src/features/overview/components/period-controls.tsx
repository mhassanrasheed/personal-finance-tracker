import Link from "next/link";
import { PeriodStepper } from "@/components/ui";
import { type Period, PERIODS, shiftPeriod } from "@/domain/dashboard";
import { periodTitle } from "./labels";

const PERIOD_LABELS: Record<Period, string> = { day: "Day", week: "Week", month: "Month" };

/** The Overview's address for a period, and for a day in it when it isn't the current one. */
export const overviewHref = (period: Period, at?: string) => `/?period=${period}${at ? `&at=${at}` : ""}`;

/** Day, week or month, and arrows to step through them. Everything below follows this choice. */
export function PeriodControls({ period, start, end, running }: { period: Period; start: string; end: string; running: boolean }) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <PeriodStepper
        title={periodTitle(period, start, end)}
        unit={period}
        previousHref={overviewHref(period, shiftPeriod(start, period, -1))}
        nextHref={running ? undefined : overviewHref(period, shiftPeriod(start, period, 1))}
      />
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
