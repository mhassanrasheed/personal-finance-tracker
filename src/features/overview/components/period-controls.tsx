import { PeriodStepper, SwitchLinks } from "@/components/ui";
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
      <SwitchLinks label="Period" options={PERIODS.map((p) => ({ href: overviewHref(p), label: PERIOD_LABELS[p], current: p === period }))} />
    </div>
  );
}
