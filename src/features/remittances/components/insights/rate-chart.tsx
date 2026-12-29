import type { RateMonth } from "@/domain/remittances";
import { monthName, monthShortYear, rateText } from "./labels";

/**
 * Rupees you got for each pound, fees included, month by month: one line, a 2px stroke with a marker per
 * month. Only transfers with the rupees entered count. Hover or focus a marker for the month's rate.
 */
export function RateChart({ months }: { months: RateMonth[] }) {
  const rates = months.map((m) => m.rate);
  const lo = Math.floor(Math.min(...rates) / 5) * 5;
  const hi = Math.max(lo + 5, Math.ceil(Math.max(...rates) / 5) * 5);
  const step = Math.max(5, Math.ceil((hi - lo) / 4 / 5) * 5);
  const ticks: number[] = [];
  // The last line sits at or above the best month, so the line never leaves the chart.
  for (let t = lo; t < hi + step; t += step) ticks.push(t);
  const top = ticks.at(-1)!;
  const y = (r: number) => ((r - lo) / (top - lo || 1)) * 100;
  const x = (i: number) => (months.length === 1 ? 50 : (i / (months.length - 1)) * 100);
  const last = months.length - 1;

  return (
    <figure>
      <figcaption className="mb-6">
        <h2 className="text-sm font-medium">Rupees for each pound, fees included</h2>
      </figcaption>
      <div className="flex">
        <div className="relative mr-2 w-14 shrink-0 text-right text-xs text-muted tabular-nums" aria-hidden>
          {ticks.map((t) => (
            <span key={t} className="absolute right-0 translate-y-1/2" style={{ bottom: `${y(t)}%` }}>
              Rs {t}
            </span>
          ))}
        </div>
        <div className="relative h-40 min-w-0 flex-1 sm:h-48">
          {ticks.map((t) => (
            <span key={t} className="absolute inset-x-0 border-t border-line" style={{ bottom: `${y(t)}%` }} aria-hidden />
          ))}
          <svg className="absolute inset-0 size-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
            <polyline
              points={months.map((m, i) => `${x(i)},${100 - y(m.rate)}`).join(" ")}
              fill="none"
              stroke="var(--accent)"
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          {months.map((m, i) => (
            <span
              key={m.month}
              tabIndex={0}
              aria-label={`${monthName(m.month)}: ${rateText(m.rate)} over ${m.count} transfer${m.count === 1 ? "" : "s"}`}
              className="group absolute flex size-6 -translate-x-1/2 translate-y-1/2 items-center justify-center outline-none"
              style={{ left: `${x(i)}%`, bottom: `${y(m.rate)}%` }}
            >
              <span className="size-2 rounded-full bg-accent ring-2 ring-surface" />
              <span
                role="tooltip"
                className={`pointer-events-none absolute bottom-full z-10 mb-1 hidden w-max rounded-lg bg-ink px-3 py-2 text-left text-xs text-page group-hover:block group-focus-visible:block ${i < 2 ? "left-0" : i > last - 2 ? "right-0" : ""}`}
              >
                <span className="block text-sm font-medium tabular-nums">{rateText(m.rate)}</span>
                <span className="block opacity-80">
                  {monthName(m.month)} · {m.count} transfer{m.count === 1 ? "" : "s"}
                </span>
              </span>
            </span>
          ))}
        </div>
      </div>
      <div className="mt-2 ml-16 flex justify-between text-xs text-muted" aria-hidden>
        <span>{monthShortYear(months[0]!.month)}</span>
        {months.length > 1 && <span>{monthShortYear(months[last]!.month)}</span>}
      </div>
    </figure>
  );
}
