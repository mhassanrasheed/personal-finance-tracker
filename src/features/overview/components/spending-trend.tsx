import Link from "next/link";
import { formatMoney } from "@/components/ui";
import { axisTicks, type Period, type PeriodTotals } from "@/domain/dashboard";
import { axisLabel, barLabel, periodTitle, rowLabel, shortDay } from "./labels";

/** Stripes mark a bar that is still growing. */
const UNFINISHED = "repeating-linear-gradient(135deg, var(--accent) 0 4px, color-mix(in srgb, var(--accent) 55%, var(--surface)) 4px 8px)";

function TrendTable({ period, trend, throughDay }: { period: Period; trend: PeriodTotals[]; throughDay: string | null }) {
  const last = trend.length - 1;
  return (
    <details className="mt-4 text-sm">
      <summary className="w-fit cursor-pointer text-secondary hover:text-ink">Show as a table</summary>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full">
          <thead className="text-left text-xs text-muted">
            <tr>
              <th className="pb-2 font-medium">{period === "day" ? "Day" : period === "week" ? "Week from" : "Month"}</th>
              <th className="pb-2 pl-3 text-right font-medium">Spent</th>
              <th className="pb-2 pl-3 text-right font-medium">Money in</th>
              <th className="pb-2 pl-3 text-right font-medium">Sent abroad</th>
            </tr>
          </thead>
          <tbody>
            {trend
              .map((t, i) => (
                <tr key={t.start} className="border-t border-line">
                  <th scope="row" className="py-2 text-left font-normal whitespace-nowrap">
                    {rowLabel(period, t.start)}
                    {i === last && throughDay && <span className="text-muted"> so far</span>}
                  </th>
                  <td className="py-2 pl-3 text-right tabular-nums">{formatMoney(t.spentMinor)}</td>
                  <td className="py-2 pl-3 text-right tabular-nums">{formatMoney(t.inMinor)}</td>
                  <td className="py-2 pl-3 text-right tabular-nums">{formatMoney(t.sentAbroadMinor)}</td>
                </tr>
              ))
              .reverse()}
          </tbody>
        </table>
      </div>
    </details>
  );
}

/**
 * One bar per period. The one being looked at is in the accent colour, striped while it is still running.
 * Hover or focus a bar for its total; click to open it.
 */
export function SpendingTrend({
  period,
  trend,
  throughDay,
  hrefFor,
}: {
  period: Period;
  trend: PeriodTotals[];
  throughDay: string | null;
  hrefFor: (start: string) => string;
}) {
  const ticks = axisTicks(Math.max(...trend.map((t) => t.spentMinor), 0));
  const top = ticks[ticks.length - 1]!;
  const last = trend.length - 1;
  const share = (minor: number) => `${(Math.max(0, minor) / top) * 100}%`;

  return (
    <figure className="@container">
      <figcaption className="mb-6 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="text-sm font-medium">
          Spending, {throughDay ? `last ${trend.length} ${period}s` : `${trend.length} ${period}s up to this one`}
        </h2>
        {throughDay && (
          <span className="flex items-center gap-2 text-xs text-muted">
            <span className="size-3 rounded-xs" style={{ background: UNFINISHED }} aria-hidden />
            {period === "day" ? "Today so far" : `Not finished, up to ${shortDay(throughDay)}`}
          </span>
        )}
      </figcaption>

      <div className="flex">
        <div className="relative mr-2 w-11 shrink-0 text-right text-xs text-muted tabular-nums" aria-hidden>
          {ticks.map((t) => (
            <span key={t} className="absolute right-0 translate-y-1/2" style={{ bottom: share(t) }}>
              {axisLabel(t, top)}
            </span>
          ))}
        </div>

        <div className="relative h-52 min-w-0 flex-1 sm:h-64">
          {ticks.map((t) => (
            <span key={t} className={`absolute inset-x-0 border-t ${t === 0 ? "border-line-strong" : "border-line"}`} style={{ bottom: share(t) }} aria-hidden />
          ))}
          <div className="absolute inset-0 flex">
            {trend.map((t, i) => {
              const selected = i === last;
              const unfinished = selected && throughDay !== null;
              const name = `${periodTitle(period, t.start, t.end)}${unfinished ? " so far" : ""}`;
              // Keep the tooltip inside the card at both ends.
              const anchor = i < 3 ? "left-0" : i > last - 3 ? "right-0" : "left-1/2 -translate-x-1/2";
              return (
                <Link
                  key={t.start}
                  href={hrefFor(t.start)}
                  aria-label={`${name}: ${formatMoney(t.spentMinor)}`}
                  aria-current={selected ? "true" : undefined}
                  className="group relative flex h-full flex-1 items-end justify-center rounded-sm px-px"
                >
                  <span
                    className={`w-full max-w-6 rounded-t-sm transition-colors ${selected ? "bg-accent" : "bg-bar group-hover:bg-secondary group-focus-visible:bg-secondary"}`}
                    style={{ height: share(t.spentMinor), minHeight: t.spentMinor > 0 ? 2 : 0, ...(unfinished && { background: UNFINISHED }) }}
                  />
                  <span
                    role="tooltip"
                    className={`pointer-events-none absolute z-10 mb-2 hidden whitespace-nowrap rounded-lg bg-ink px-3 py-2 text-left text-xs text-page group-hover:block group-focus-visible:block ${anchor}`}
                    style={{ bottom: share(t.spentMinor) }}
                  >
                    <span className="block text-sm font-medium tabular-nums">{formatMoney(t.spentMinor)}</span>
                    <span className="block opacity-80">{name}</span>
                  </span>
                </Link>
              );
            })}
          </div>
        </div>
      </div>

      {/* Every other label where the chart is narrow, always keeping the last one. */}
      <div className="mt-2 ml-13 flex text-xs text-muted" aria-hidden>
        {trend.map((t, i) => (
          <span key={t.start} className={`flex min-w-0 flex-1 justify-center whitespace-nowrap ${i === last ? "font-medium text-ink" : (last - i) % 2 ? "invisible @lg:visible" : ""}`}>
            {barLabel(period, t.start)}
          </span>
        ))}
      </div>

      <TrendTable period={period} trend={trend} throughDay={throughDay} />
    </figure>
  );
}
