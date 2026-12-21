import { Card, formatMoney, LeadFigure, SideFigure, SideFigures, SwitchLinks } from "@/components/ui";
import { axisTicks } from "@/domain/dashboard";
import { type HomeExpenses, remittanceHref, type RemittanceView } from "@/domain/remittances";
import { transfers } from "../format";
import { change, monthName, percent } from "./labels";
import { PURPOSE_COLOUR } from "./purpose-colours";

const COLOUR = PURPOSE_COLOUR.home;
const striped = `repeating-linear-gradient(135deg, ${COLOUR} 0 4px, color-mix(in srgb, ${COLOUR} 50%, var(--surface)) 4px 8px)`;
const axis = (minor: number) => `£${(minor / 100).toLocaleString("en-GB")}`;
const th = "pb-2 pl-3 text-right font-medium";
const td = "py-2 pl-3 text-right tabular-nums";

const changeLine = (c: number | null, minor: number | null) =>
  c === null || minor === null ? "–" : `${change(c)} (${minor >= 0 ? "+" : "−"}${formatMoney(Math.abs(minor))})`;

/** Money sent for home expenses: each year, this year against last year so far, and a year's months. */
export function HomeExpensesSection({ home, view }: { home: HomeExpenses; view: RemittanceView }) {
  if (home.years.length === 0) return null;
  const latest = home.years[0]!;
  const selected = home.years.find((y) => y.year === view.homeYear) ?? latest;
  const months = home.monthsOf(selected.year);
  const chronological = [...home.years].reverse();
  const ticks = axisTicks(Math.max(...home.years.map((y) => y.paidMinor)));
  const top = ticks.at(-1) || 100;
  const before = Number(latest.year) - 1;

  return (
    <Card className="sm:p-6" id="home-expenses">
      <h2 className="mb-4 text-sm font-medium">Home expenses</h2>
      <div className="flex flex-wrap items-start justify-between gap-x-12 gap-y-6">
        <LeadFigure label={latest.soFar ? `Sent for home in ${latest.year} so far` : `Sent for home in ${latest.year}`} minor={latest.paidMinor}>
          <p className="mt-2 text-sm text-muted">
            {latest.change === null ? (
              `Nothing for home by this point in ${before}`
            ) : (
              <>
                <span className="font-medium text-ink">{changeLine(latest.change, latest.changeMinor)}</span> vs {latest.soFar ? "this point in" : "all of"} {before}
              </>
            )}
          </p>
        </LeadFigure>
        <SideFigures>
          <SideFigure label="A month" value={formatMoney(latest.perMonthMinor)}>
            <span className="mt-1 block text-sm text-muted">over {latest.months} month{latest.months === 1 ? "" : "s"}</span>
          </SideFigure>
          <SideFigure label="Of everything sent" value={percent(latest.share)}>
            <span className="mt-1 block text-sm text-muted">{transfers(latest.count)}</span>
          </SideFigure>
        </SideFigures>
      </div>

      <figure className="mt-8">
        <figcaption className="mb-4 text-xs text-muted">Each year{latest.soFar && "; this year is striped while it runs"}</figcaption>
        <div className="flex">
          <div className="relative mr-2 w-14 shrink-0 text-right text-xs text-muted tabular-nums" aria-hidden>
            {ticks.map((t) => (
              <span key={t} className="absolute right-0 translate-y-1/2" style={{ bottom: `${(t / top) * 100}%` }}>
                {axis(t)}
              </span>
            ))}
          </div>
          <div className="relative h-36 min-w-0 flex-1">
            {ticks.map((t) => (
              <span key={t} className={`absolute inset-x-0 border-t ${t === 0 ? "border-line-strong" : "border-line"}`} style={{ bottom: `${(t / top) * 100}%` }} aria-hidden />
            ))}
            <div className="absolute inset-0 flex gap-2">
              {chronological.map((y, i) => (
                <div
                  key={y.year}
                  tabIndex={0}
                  aria-label={`${y.year}${y.soFar ? " so far" : ""}: ${formatMoney(y.paidMinor)} for home, ${transfers(y.count)}`}
                  className="group relative h-full flex-1 outline-none"
                >
                  <span
                    className="absolute inset-x-0 bottom-0 mx-auto max-w-12 rounded-t-sm transition-opacity group-hover:opacity-80 group-focus-visible:opacity-80"
                    style={{ height: `${(y.paidMinor / top) * 100}%`, minHeight: 2, background: y.soFar ? striped : COLOUR }}
                  />
                  <span
                    role="tooltip"
                    className={`pointer-events-none absolute z-10 mb-2 hidden w-max rounded-lg bg-ink px-3 py-2 text-left text-xs text-page group-hover:block group-focus-visible:block ${i === 0 ? "left-0" : i === chronological.length - 1 ? "right-0" : "left-1/2 -translate-x-1/2"}`}
                    style={{ bottom: `${(y.paidMinor / top) * 100}%` }}
                  >
                    <span className="block text-sm font-medium tabular-nums">{formatMoney(y.paidMinor)}</span>
                    <span className="block opacity-80">
                      {y.year}
                      {y.soFar && " so far"} · {transfers(y.count)} · {formatMoney(y.perMonthMinor)} a month
                    </span>
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="mt-2 ml-16 flex gap-2 text-xs text-muted" aria-hidden>
          {chronological.map((y) => (
            <span key={y.year} className={`flex-1 text-center ${y.year === latest.year ? "font-medium text-ink" : ""}`}>
              {y.year}
            </span>
          ))}
        </div>
      </figure>

      <div className="mt-6 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted">
            <tr>
              <th className="pb-2 font-medium">Year</th>
              <th className={th}>Sent</th>
              <th className={th}>Transfers</th>
              <th className={th}>A month</th>
              <th className={th}>Change</th>
              <th className={th}>Of all sent</th>
            </tr>
          </thead>
          <tbody>
            {home.years.map((y) => (
              <tr key={y.year} className="border-t border-line">
                <th scope="row" className="py-2 text-left font-normal whitespace-nowrap">
                  {y.year}
                  {y.soFar && <span className="text-muted"> so far</span>}
                </th>
                <td className={`${td} font-medium`}>{formatMoney(y.paidMinor)}</td>
                <td className={td}>{y.count}</td>
                <td className={td}>{formatMoney(y.perMonthMinor)}</td>
                <td className={`${td} whitespace-nowrap`}>{changeLine(y.change, y.changeMinor)}</td>
                <td className={td}>{percent(y.share)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {latest.soFar && <p className="mt-2 text-xs text-muted">This year&apos;s change is against last year up to the same day.</p>}
      </div>

      <div className="mt-8">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-medium">Month by month, {selected.year}</h3>
          {home.years.length > 1 && (
            <SwitchLinks
              label="Year to list"
              scroll={false}
              options={home.years.map((y) => ({ href: `${remittanceHref({ ...view, homeYear: y.year === latest.year ? null : y.year })}#home-expenses`, label: y.year, current: y.year === selected.year }))}
            />
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted">
              <tr>
                <th className="pb-2 font-medium">Month</th>
                <th className={th}>Transfers</th>
                <th className={th}>Sent</th>
              </tr>
            </thead>
            <tbody>
              {months.map((m) => (
                <tr key={m.month} className="border-t border-line">
                  <th scope="row" className="py-2 text-left font-normal whitespace-nowrap">
                    {monthName(m.month)}
                  </th>
                  <td className={`${td} ${m.count === 0 ? "text-muted" : ""}`}>{m.count}</td>
                  <td className={`${td} ${m.count === 0 ? "text-muted" : "font-medium"}`}>{formatMoney(m.paidMinor)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Card>
  );
}
