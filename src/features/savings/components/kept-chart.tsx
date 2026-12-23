import { formatMoney } from "@/components/ui";
import { axisTicks } from "@/domain/dashboard";
import type { SavingsMonth } from "@/domain/savings";
import { monthName, monthShort, rateText } from "./labels";

/** Stripes mark the month still running. */
const striped = (colour: string) => `repeating-linear-gradient(135deg, ${colour} 0 4px, color-mix(in srgb, ${colour} 50%, var(--surface)) 4px 8px)`;

const SERIES = [
  { key: "investedMinor", label: "Invested", colour: "var(--accent)" },
  { key: "intoPotsMinor", label: "Into pots", colour: "var(--purpose-2)" },
  { key: "leftMinor", label: "Left in your accounts", colour: "var(--bar)" },
] as const;

const axis = (minor: number) => `${minor < 0 ? "−" : ""}£${Math.abs(minor / 100).toLocaleString("en-GB")}`;

/** Each part's place: parts above zero stack up from the line, parts below stack down from it. */
function segments(m: SavingsMonth, series: readonly (typeof SERIES)[number][]) {
  let up = 0;
  let down = 0;
  return series.map((s) => {
    const v = m[s.key];
    const from = v >= 0 ? up : down + v;
    if (v >= 0) up += v;
    else down += v;
    return { ...s, value: v, from, joined: v >= 0 ? from > 0 : from + Math.abs(v) < 0 };
  });
}

/**
 * What you kept each month, one bar each, split into what you invested, moved into pots and left in your accounts.
 * Above the line is money kept; below it, months where more went out than came in (or money came back out of
 * investments). The current month is striped while it runs. Hover or focus a bar for its figures.
 */
export function KeptChart({ months }: { months: SavingsMonth[] }) {
  // Pots only get a colour once you have moved money into one.
  const series = SERIES.filter((s) => s.key !== "intoPotsMinor" || months.some((m) => m.intoPotsMinor !== 0));
  const parts = months.map((m) => segments(m, series));
  const most = Math.max(0, ...parts.map((p) => p.reduce((s, x) => s + Math.max(0, x.value), 0)));
  const least = Math.max(0, ...parts.map((p) => -p.reduce((s, x) => s + Math.min(0, x.value), 0)));
  // One step size both ways, so bars above and below the line compare.
  const size = axisTicks(Math.max(most, least))[1] ?? 100;
  const top = Math.ceil(most / size) * size;
  const bottom = Math.ceil(least / size) * size;
  const span = top + bottom || size;
  const ticks: number[] = [];
  for (let t = -bottom; t <= top; t += size) ticks.push(t);
  const pos = (minor: number) => `${((minor + bottom) / span) * 100}%`;
  const last = months.length - 1;

  return (
    <figure className="@container">
      <figcaption className="mb-6 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
        <h2 className="text-sm font-medium">Kept each month</h2>
        <span className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
          {series.map((s) => (
            <span key={s.key} className="flex items-center gap-2">
              <span className="size-3 rounded-xs" style={{ background: s.colour }} aria-hidden />
              {s.label}
            </span>
          ))}
          {!months[last]?.finished && (
            <span className="flex items-center gap-2">
              <span className="size-3 rounded-xs" style={{ background: striped("var(--bar)") }} aria-hidden />
              This month so far
            </span>
          )}
        </span>
      </figcaption>
      <div className="flex">
        <div className="relative mr-2 w-14 shrink-0 text-right text-xs text-muted tabular-nums" aria-hidden>
          {ticks.map((t) => (
            <span key={t} className="absolute right-0 translate-y-1/2" style={{ bottom: pos(t) }}>
              {axis(t)}
            </span>
          ))}
        </div>
        <div className="relative h-52 min-w-0 flex-1 sm:h-64">
          {ticks.map((t) => (
            <span key={t} className={`absolute inset-x-0 border-t ${t === 0 ? "border-line-strong" : "border-line"}`} style={{ bottom: pos(t) }} aria-hidden />
          ))}
          <div className="absolute inset-0 flex">
            {months.map((m, i) => {
              const anchor = i < 3 ? "left-0" : i > last - 3 ? "right-0" : "left-1/2 -translate-x-1/2";
              const name = `${monthName(m.month)}${m.finished ? "" : " so far"}`;
              const tip = Math.max(0, ...parts[i]!.map((p) => p.from + Math.max(0, p.value)));
              return (
                <div
                  key={m.month}
                  tabIndex={0}
                  aria-label={`${name}: kept ${formatMoney(m.keptMinor)}, ${rateText(m.rate)} of income, invested ${formatMoney(m.investedMinor)}, into pots ${formatMoney(m.intoPotsMinor)}, left in your accounts ${formatMoney(m.leftMinor)}`}
                  className="group relative h-full flex-1 px-px outline-none"
                >
                  {parts[i]!.map((p) =>
                    p.value === 0 ? null : (
                      <span
                        key={p.key}
                        className={`absolute inset-x-px mx-auto max-w-6 transition-opacity group-hover:opacity-80 group-focus-visible:opacity-80 ${p.value > 0 ? "rounded-t-sm" : "rounded-b-sm"}`}
                        style={{
                          bottom: pos(p.from),
                          height: `${(Math.abs(p.value) / span) * 100}%`,
                          minHeight: 2,
                          background: m.finished ? p.colour : striped(p.colour),
                          // A 2px gap where one part sits on another.
                          ...(p.joined && (p.value > 0 ? { borderBottom: "2px solid var(--surface)" } : { borderTop: "2px solid var(--surface)" })),
                        }}
                      />
                    ),
                  )}
                  <span role="tooltip" className={`pointer-events-none absolute z-10 mb-2 hidden w-max rounded-lg bg-ink px-3 py-2 text-left text-xs text-page group-hover:block group-focus-visible:block ${anchor}`} style={{ bottom: pos(tip) }}>
                    <span className="block text-sm font-medium tabular-nums">
                      Kept {formatMoney(m.keptMinor)} · {rateText(m.rate)}
                    </span>
                    <span className="block opacity-80">{name}</span>
                    <span className="mt-1 block tabular-nums opacity-80">
                      Invested {formatMoney(m.investedMinor)}
                      {m.intoPotsMinor !== 0 && ` · into pots ${formatMoney(m.intoPotsMinor)}`} · left {formatMoney(m.leftMinor)}
                    </span>
                    <span className="block tabular-nums opacity-80">
                      In {formatMoney(m.incomeMinor)} · spent {formatMoney(m.spentMinor)} · sent home {formatMoney(m.sentHomeMinor)}
                    </span>
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
      {/* Every other label where the chart is narrow, always keeping the last one. */}
      <div className="mt-2 ml-16 flex text-xs text-muted" aria-hidden>
        {months.map((m, i) => (
          <span key={m.month} className={`flex min-w-0 flex-1 flex-col items-center whitespace-nowrap ${(last - i) % 2 ? "invisible @lg:visible" : ""}`}>
            <span className={i === last ? "font-medium text-ink" : ""}>{monthShort(m.month)}</span>
            <span className="tabular-nums">{rateText(m.rate)}</span>
          </span>
        ))}
      </div>
    </figure>
  );
}
