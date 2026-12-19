import Link from "next/link";
import { formatMoney } from "@/components/ui";
import type { Period, PeriodTotals } from "@/domain/dashboard";
import { barLabel, periodTitle } from "./labels";

const HEIGHT = 160;

/** One bar per period, the current one solid. Hover or focus a bar for its total; click to open it. */
export function SpendingTrend({ period, trend, hrefFor }: { period: Period; trend: PeriodTotals[]; hrefFor: (start: string) => string }) {
  const max = Math.max(...trend.map((t) => t.spentMinor), 1);
  const last = trend.length - 1;
  return (
    <figure>
      <div className="relative flex items-end gap-0.5 border-b border-zinc-200 dark:border-zinc-800" style={{ height: HEIGHT }}>
        <span className="pointer-events-none absolute left-0 top-0 text-[11px] text-zinc-400 tabular-nums">{formatMoney(max)}</span>
        {trend.map((t, i) => {
          const h = t.spentMinor > 0 ? Math.max(2, Math.round((t.spentMinor / max) * (HEIGHT - 20))) : 0;
          const title = `${periodTitle(period, t.start, t.end)}: ${formatMoney(t.spentMinor)}`;
          // Keep the tooltip inside the chart at both ends.
          const anchor = i < 2 ? "left-0" : i > last - 3 ? "right-0" : "left-1/2 -translate-x-1/2";
          return (
            <Link key={t.start} href={hrefFor(t.start)} aria-label={title} className="group relative flex h-full flex-1 items-end justify-center outline-none">
              <span
                className={`w-full max-w-10 rounded-t ${i === last ? "bg-brand-500" : "bg-brand-500/35 group-hover:bg-brand-500/60 group-focus-visible:bg-brand-500/60"}`}
                style={{ height: h }}
              />
              <span
                role="tooltip"
                className={`pointer-events-none absolute bottom-full z-10 mb-1 hidden ${anchor} whitespace-nowrap rounded-md bg-zinc-900 px-2 py-1 text-xs text-white shadow group-hover:block group-focus-visible:block dark:bg-zinc-100 dark:text-zinc-900`}
              >
                {title}
              </span>
            </Link>
          );
        })}
      </div>
      <div className="mt-1 flex gap-0.5 text-center text-[10px] text-zinc-500">
        {trend.map((t) => (
          <span key={t.start} className="flex-1 truncate">
            {barLabel(period, t.start)}
          </span>
        ))}
      </div>
      <figcaption className="sr-only">
        <table>
          <tbody>
            {trend.map((t) => (
              <tr key={t.start}>
                <th>{periodTitle(period, t.start, t.end)}</th>
                <td>{formatMoney(t.spentMinor)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </figcaption>
    </figure>
  );
}
