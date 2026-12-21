import { formatMoney } from "@/components/ui";
import { axisTicks } from "@/domain/dashboard";
import { PURPOSE_LABELS, type PeriodInsight } from "@/domain/remittances";
import { monthName, monthShort } from "./labels";
import { PURPOSE_COLOUR, REMITTANCE_PURPOSES } from "./purpose-colours";

const axis = (minor: number) => `£${(minor / 100).toLocaleString("en-GB")}`;

/** Purposes that appear in these months, in their fixed order, so the legend lists only what's drawn. */
export const usedPurposes = (periods: readonly PeriodInsight[]) => REMITTANCE_PURPOSES.filter((p) => periods.some((m) => m.byPurpose[p] > 0));

export function PurposeLegend({ periods }: { periods: readonly PeriodInsight[] }) {
  return (
    <span className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
      {usedPurposes(periods).map((p) => (
        <span key={p} className="flex items-center gap-2">
          <span className="size-3 rounded-xs" style={{ background: PURPOSE_COLOUR[p] }} aria-hidden />
          {PURPOSE_LABELS[p]}
        </span>
      ))}
    </span>
  );
}

/**
 * What you sent each month, one bar each, stacked by purpose in a fixed order with a 2px gap between parts.
 * The current month is the last bar. Hover or focus a bar for its figures.
 */
export function PurposeChart({ months }: { months: PeriodInsight[] }) {
  const ticks = axisTicks(Math.max(0, ...months.map((m) => m.paidMinor)));
  const top = ticks.at(-1) || 100;
  const last = months.length - 1;
  const used = usedPurposes(months);

  return (
    <figure className="@container">
      <figcaption className="mb-6 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
        <h2 className="text-sm font-medium">Sent each month, by purpose</h2>
        <PurposeLegend periods={months} />
      </figcaption>
      <div className="flex">
        <div className="relative mr-2 w-14 shrink-0 text-right text-xs text-muted tabular-nums" aria-hidden>
          {ticks.map((t) => (
            <span key={t} className="absolute right-0 translate-y-1/2" style={{ bottom: `${(t / top) * 100}%` }}>
              {axis(t)}
            </span>
          ))}
        </div>
        <div className="relative h-52 min-w-0 flex-1 sm:h-64">
          {ticks.map((t) => (
            <span key={t} className={`absolute inset-x-0 border-t ${t === 0 ? "border-line-strong" : "border-line"}`} style={{ bottom: `${(t / top) * 100}%` }} aria-hidden />
          ))}
          <div className="absolute inset-0 flex">
            {months.map((m, i) => {
              const anchor = i < 3 ? "left-0" : i > last - 3 ? "right-0" : "left-1/2 -translate-x-1/2";
              let from = 0;
              const parts = used
                .filter((p) => m.byPurpose[p] > 0)
                .map((p, j) => {
                  const part = { p, from, value: m.byPurpose[p], joined: j > 0 };
                  from += m.byPurpose[p];
                  return part;
                });
              const name = `${monthName(m.key)}${i === last ? " so far" : ""}`;
              return (
                <div
                  key={m.key}
                  tabIndex={0}
                  aria-label={`${name}: ${formatMoney(m.paidMinor)} in ${m.count} transfers${parts.map((x) => `, ${PURPOSE_LABELS[x.p]} ${formatMoney(x.value)}`).join("")}`}
                  className="group relative h-full flex-1 px-px outline-none"
                >
                  {parts.map((x, j) => (
                    <span
                      key={x.p}
                      className={`absolute inset-x-px mx-auto max-w-6 transition-opacity group-hover:opacity-80 group-focus-visible:opacity-80 ${j === parts.length - 1 ? "rounded-t-sm" : ""}`}
                      style={{
                        bottom: `${(x.from / top) * 100}%`,
                        height: `${(x.value / top) * 100}%`,
                        minHeight: 2,
                        background: PURPOSE_COLOUR[x.p],
                        ...(x.joined && { borderBottom: "2px solid var(--surface)" }),
                      }}
                    />
                  ))}
                  {m.count > 0 && (
                    <span role="tooltip" className={`pointer-events-none absolute z-10 mb-2 hidden w-max rounded-lg bg-ink px-3 py-2 text-left text-xs text-page group-hover:block group-focus-visible:block ${anchor}`} style={{ bottom: `${(m.paidMinor / top) * 100}%` }}>
                      <span className="block text-sm font-medium tabular-nums">{formatMoney(m.paidMinor)}</span>
                      <span className="block opacity-80">
                        {name} · {m.count} transfer{m.count === 1 ? "" : "s"}
                      </span>
                      {parts
                        .slice()
                        .reverse()
                        .map((x) => (
                          <span key={x.p} className="mt-1 flex items-center gap-2 tabular-nums">
                            <span className="size-2 rounded-xs" style={{ background: PURPOSE_COLOUR[x.p] }} aria-hidden />
                            {PURPOSE_LABELS[x.p]} {formatMoney(x.value)}
                          </span>
                        ))}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
      {/* Every other label where the chart is narrow, always keeping the last one. */}
      <div className="mt-2 ml-16 flex text-xs text-muted" aria-hidden>
        {months.map((m, i) => (
          <span key={m.key} className={`min-w-0 flex-1 text-center whitespace-nowrap ${(last - i) % 2 ? "invisible @lg:visible" : ""} ${i === last ? "font-medium text-ink" : ""}`}>
            {monthShort(m.key)}
          </span>
        ))}
      </div>
    </figure>
  );
}
