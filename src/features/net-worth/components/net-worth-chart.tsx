import { formatMoney } from "@/components/ui";
import { axisTicks } from "@/domain/dashboard";
import type { NetWorthMonth } from "@/domain/net-worth";
import { axisMoney, monthName, monthShort, monthShortYear } from "./labels";

const W = 600;
const H = 200;

/**
 * Net worth at each month end, as one line from the zero line up (or down, while you owe more than you have).
 * Dashed where balances were worked back from a later one. Hover or focus a month for its parts.
 */
export function NetWorthChart({ months }: { months: NetWorthMonth[] }) {
  if (months.length < 2) return null;
  const most = Math.max(0, ...months.map((m) => m.totalMinor));
  const least = Math.max(0, ...months.map((m) => -m.totalMinor));
  const size = axisTicks(Math.max(most, least))[1] ?? 100;
  const top = Math.ceil(most / size) * size;
  const bottom = Math.ceil(least / size) * size;
  const span = top + bottom || size;
  const ticks: number[] = [];
  for (let t = 0 - bottom; t <= top; t += size) ticks.push(t);

  const last = months.length - 1;
  const share = (minor: number) => (minor + bottom) / span;
  const pos = (minor: number) => `${share(minor) * 100}%`;
  const left = (i: number) => `${(i / last) * 100}%`;
  const point = (i: number) => `${(i / last) * W},${H - share(months[i]!.totalMinor) * H}`;
  // The line is known from the first month after which nothing was worked back.
  const known = months.findLastIndex((m) => m.workedBack) + 1;
  const line = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => point(from + i)).join(" ");
  const joins = Math.min(known, last);
  // Far enough apart on a phone, and clear of "Today".
  const labelEvery = last > 14 ? 6 : last > 5 ? 3 : 2;

  return (
    <figure className="@container">
      <figcaption className="mb-6 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
        <h2 className="text-sm font-medium">Net worth at the end of each month</h2>
        {known > 0 && (
          <span className="flex items-center gap-2 text-xs text-muted">
            <svg width="20" height="2" aria-hidden>
              <line x1="0" y1="1" x2="20" y2="1" stroke="var(--accent)" strokeWidth={2} strokeDasharray="4 4" />
            </svg>
            Worked back from later balances
          </span>
        )}
      </figcaption>
      <div className="flex">
        <div className="relative mr-2 w-14 shrink-0 text-right text-xs text-muted tabular-nums" aria-hidden>
          {ticks.map((t) => (
            <span key={t} className="absolute right-0 translate-y-1/2" style={{ bottom: pos(t) }}>
              {axisMoney(t)}
            </span>
          ))}
        </div>
        <div className="relative mr-2 h-52 min-w-0 flex-1 sm:h-64">
          {ticks.map((t) => (
            <span key={t} className={`absolute inset-x-0 border-t ${t === 0 ? "border-line-strong" : "border-line"}`} style={{ bottom: pos(t) }} aria-hidden />
          ))}
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" fill="none" stroke="var(--accent)" strokeWidth={2} strokeLinejoin="round" aria-hidden>
            {joins > 0 && <polyline points={line(0, joins)} strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />}
            {joins < last && <polyline points={line(joins, last)} vectorEffect="non-scaling-stroke" />}
          </svg>
          {months.map((m, i) => {
            const name = i === last ? "Today" : `End of ${monthName(m.month)}`;
            // Low points show their figures above them, high ones below, so the box stays inside the card.
            const low = share(m.totalMinor) < 0.5;
            return (
              <span key={m.month} className="absolute inset-y-0 w-0" style={{ left: left(i) }}>
                <span
                  tabIndex={0}
                  aria-label={`${name}: ${formatMoney(m.totalMinor)}. In accounts ${formatMoney(m.accountsMinor)}, pots ${formatMoney(m.potsMinor)}, investments ${formatMoney(m.investmentsMinor)}, cards ${formatMoney(m.cardsMinor)}, loans ${formatMoney(m.loansMinor)}${m.workedBack ? ". Worked back" : ""}`}
                  className="group absolute inset-y-0 -translate-x-1/2 outline-none"
                  style={{ width: `max(12px, calc(${100 / last}cqw * 0.85))` }}
                >
                  <span className="absolute inset-y-0 left-1/2 hidden border-l border-line-strong group-hover:block group-focus-visible:block" />
                  <span
                    className={`absolute left-1/2 size-2.5 -translate-x-1/2 translate-y-1/2 rounded-full border-2 border-surface bg-accent ${i === last ? "" : "opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"}`}
                    style={{ bottom: pos(m.totalMinor) }}
                  />
                  <span
                    role="tooltip"
                    className={`pointer-events-none absolute z-10 hidden w-52 rounded-lg bg-ink px-3 py-2 text-left text-xs text-page group-hover:block group-focus-visible:block ${low ? "mb-3" : "mt-3"} ${i / last < 0.3 ? "left-1/2" : i / last > 0.7 ? "right-1/2" : "left-1/2 -translate-x-1/2"}`}
                    style={low ? { bottom: pos(m.totalMinor) } : { top: `${(1 - share(m.totalMinor)) * 100}%` }}
                  >
                    <span className="block text-sm font-medium tabular-nums">{formatMoney(m.totalMinor)}</span>
                    <span className="block opacity-80">
                      {name}
                      {m.workedBack ? ", worked back" : ""}
                    </span>
                    <span className="mt-1 block border-t border-current/20 pt-1 tabular-nums">
                      {(
                        [
                          ["Accounts", m.accountsMinor],
                          ["Pots", m.potsMinor],
                          ["Investments", m.investmentsMinor],
                          ["Cards", m.cardsMinor],
                          ["Loans", m.loansMinor],
                        ] as const
                      ).map(([label, minor]) =>
                        minor === 0 ? null : (
                          <span key={label} className="flex justify-between gap-4">
                            <span className="opacity-80">{label}</span>
                            {formatMoney(minor)}
                          </span>
                        ),
                      )}
                    </span>
                  </span>
                </span>
              </span>
            );
          })}
        </div>
      </div>
      <div className="relative mt-2 mr-2 ml-16 h-4 text-xs text-muted" aria-hidden>
        {months.map((m, i) =>
          i === last || (last - i) % labelEvery === 0 ? (
            <span key={m.month} className={`absolute whitespace-nowrap ${i === 0 ? "" : i === last ? "-translate-x-full font-medium text-ink" : "-translate-x-1/2"}`} style={{ left: left(i) }}>
              {i === last ? "Today" : monthShort(m.month)}
            </span>
          ) : null,
        )}
      </div>
      <details className="mt-4 text-sm">
        <summary className="w-fit cursor-pointer text-secondary hover:text-ink">Show as a table</summary>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full">
            <caption className="sr-only">Net worth and its parts at the end of each month</caption>
            <thead className="text-left text-xs text-muted">
              <tr>
                <th className="pb-2 font-medium">Month end</th>
                {["Net worth", "Accounts", "Pots", "Investments", "Cards", "Loans"].map((h) => (
                  <th key={h} className="pb-2 pl-4 text-right font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[...months].reverse().map((m, i) => (
                <tr key={m.month} className="border-t border-line">
                  <th scope="row" className="py-2 text-left font-normal whitespace-nowrap">
                    {i === 0 ? "Today" : monthShortYear(m.month)}
                    {m.workedBack && <span className="text-muted"> (worked back)</span>}
                  </th>
                  <td className="py-2 pl-4 text-right font-medium tabular-nums">{formatMoney(m.totalMinor)}</td>
                  {[m.accountsMinor, m.potsMinor, m.investmentsMinor, m.cardsMinor, m.loansMinor].map((minor, c) => (
                    <td key={c} className="py-2 pl-4 text-right tabular-nums">
                      {formatMoney(minor)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
