import { formatMoney } from "@/components/ui";
import { axisTicks } from "@/domain/dashboard";
import { axisMoney, monthShort, monthShortYear } from "./labels";

const W = 600;
const H = 160;

/** What you owed at each month end, as one line. Hover or focus a month for its balance; a table is underneath. */
export function BalanceChart({ name, history, currency }: { name: string; history: { month: string; owedMinor: number }[]; currency: string }) {
  if (history.length < 2) return null;
  const ticks = axisTicks(Math.max(...history.map((h) => h.owedMinor), 0));
  const top = ticks[ticks.length - 1]!;
  const x = (i: number) => (i / (history.length - 1)) * W;
  const y = (minor: number) => H - (Math.max(0, minor) / top) * H;
  const points = history.map((h, i) => `${x(i)},${y(h.owedMinor)}`).join(" ");
  const last = history.length - 1;
  const left = (i: number) => `${(i / last) * 100}%`;

  return (
    <figure className="@container">
      <figcaption className="mb-3 text-sm text-secondary">Owed at each month end</figcaption>
      <div className="flex">
        <div className="relative mr-2 w-11 shrink-0 text-right text-xs text-muted tabular-nums" aria-hidden>
          {ticks.map((t) => (
            <span key={t} className="absolute right-0 translate-y-1/2" style={{ bottom: `${(t / top) * 100}%` }}>
              {axisMoney(t)}
            </span>
          ))}
        </div>
        <div className="relative h-32 min-w-0 flex-1 sm:h-40">
          {ticks.map((t) => (
            <span key={t} className={`absolute inset-x-0 border-t ${t === 0 ? "border-line-strong" : "border-line"}`} style={{ bottom: `${(t / top) * 100}%` }} aria-hidden />
          ))}
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" aria-hidden>
            <polyline points={points} fill="none" stroke="var(--accent)" strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
          </svg>
          {history.map((h, i) => (
            <span key={h.month} className="absolute inset-y-0 w-0" style={{ left: left(i) }}>
              <span
                tabIndex={0}
                aria-label={`${monthShortYear(h.month)}: ${formatMoney(h.owedMinor, currency)}`}
                className="group absolute inset-y-0 -translate-x-1/2 outline-none"
                style={{ width: `max(16px, calc(${100 / last}cqw))` }}
              >
                <span
                  className={`absolute left-1/2 size-2.5 -translate-x-1/2 translate-y-1/2 rounded-full border-2 border-surface ${i === last ? "bg-accent" : "bg-accent opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"}`}
                  style={{ bottom: `${(Math.max(0, h.owedMinor) / top) * 100}%` }}
                />
                <span
                  role="tooltip"
                  className={`pointer-events-none absolute z-10 mb-3 hidden whitespace-nowrap rounded-lg bg-ink px-3 py-2 text-left text-xs text-page group-hover:block group-focus-visible:block ${i < 2 ? "left-0" : i > last - 2 ? "right-0" : "left-1/2 -translate-x-1/2"}`}
                  style={{ bottom: `${(Math.max(0, h.owedMinor) / top) * 100}%` }}
                >
                  <span className="block text-sm font-medium tabular-nums">{formatMoney(h.owedMinor, currency)}</span>
                  <span className="block opacity-80">{i === last ? "Now" : `End of ${monthShortYear(h.month)}`}</span>
                </span>
              </span>
            </span>
          ))}
        </div>
      </div>
      <div className="relative mt-2 ml-13 h-4 text-xs text-muted" aria-hidden>
        {history.map((h, i) =>
          i === 0 || i === last || (last - i) % 3 === 0 ? (
            <span key={h.month} className={`absolute whitespace-nowrap ${i === 0 ? "" : i === last ? "-translate-x-full font-medium text-ink" : "-translate-x-1/2"}`} style={{ left: left(i) }}>
              {i === last ? "Now" : monthShort(h.month)}
            </span>
          ) : null,
        )}
      </div>
      <details className="mt-3 text-sm">
        <summary className="w-fit cursor-pointer text-secondary hover:text-ink">Show as a table</summary>
        <table className="mt-2 w-full">
          <caption className="sr-only">What you owed on {name} at each month end</caption>
          <thead className="text-left text-xs text-muted">
            <tr>
              <th className="pb-2 font-medium">Month end</th>
              <th className="pb-2 pl-3 text-right font-medium">Owed</th>
            </tr>
          </thead>
          <tbody>
            {[...history].reverse().map((h, i) => (
              <tr key={h.month} className="border-t border-line">
                <th scope="row" className="py-2 text-left font-normal">
                  {i === 0 ? "Now" : monthShortYear(h.month)}
                </th>
                <td className="py-2 pl-3 text-right tabular-nums">{formatMoney(h.owedMinor, currency)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
