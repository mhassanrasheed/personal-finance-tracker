import { Card, formatMoney, Notice } from "@/components/ui";
import { axisTicks } from "@/domain/dashboard";
import type { Pots } from "@/domain/pots";
import { monthName, monthShort } from "./labels";

const POT_COLOUR = "var(--purpose-2)";
/** Stripes mark balances worked back from transfers rather than read from the bank. */
const striped = `repeating-linear-gradient(135deg, ${POT_COLOUR} 0 4px, color-mix(in srgb, ${POT_COLOUR} 45%, var(--surface)) 4px 8px)`;
const axis = (minor: number) => `£${(minor / 100).toLocaleString("en-GB")}`;
const pct = (x: number) => `${Math.round(x * 100)}%`;

/** What was in your pots at the end of each month. Hover or focus a bar for its figure. */
function PotsChart({ months }: { months: Pots["months"] }) {
  const most = Math.max(0, ...months.map((m) => m.balanceMinor));
  const ticks = axisTicks(most);
  const top = ticks.at(-1) || 100;
  const last = months.length - 1;
  const anyEstimated = months.some((m) => m.estimated);
  return (
    <figure className="@container">
      <figcaption className="mb-6 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
        <h3 className="text-sm font-medium">In your pots at the end of each month</h3>
        {anyEstimated && (
          <span className="flex items-center gap-2 text-xs text-muted">
            <span className="size-3 rounded-xs" style={{ background: striped }} aria-hidden />
            Worked back from your transfers
          </span>
        )}
      </figcaption>
      <div className="flex">
        <div className="relative mr-2 w-14 shrink-0 text-right text-xs text-muted tabular-nums" aria-hidden>
          {ticks.map((t) => (
            <span key={t} className="absolute right-0 translate-y-1/2" style={{ bottom: `${(t / top) * 100}%` }}>
              {axis(t)}
            </span>
          ))}
        </div>
        <div className="relative h-40 min-w-0 flex-1">
          {ticks.map((t) => (
            <span key={t} className={`absolute inset-x-0 border-t ${t === 0 ? "border-line-strong" : "border-line"}`} style={{ bottom: `${(t / top) * 100}%` }} aria-hidden />
          ))}
          <div className="absolute inset-0 flex items-end">
            {months.map((m, i) => {
              const anchor = i < 3 ? "left-0" : i > last - 3 ? "right-0" : "left-1/2 -translate-x-1/2";
              const height = `${(Math.max(0, m.balanceMinor) / top) * 100}%`;
              const label = `${monthName(m.month)}${i === last ? " so far" : ""}: ${formatMoney(m.balanceMinor)}${m.estimated ? ", worked back from transfers" : ""}`;
              return (
                <div key={m.month} tabIndex={0} aria-label={label} className="group relative h-full flex-1 px-px outline-none">
                  <span
                    className="absolute inset-x-px bottom-0 mx-auto max-w-6 rounded-t-sm transition-opacity group-hover:opacity-80 group-focus-visible:opacity-80"
                    style={{ height, minHeight: m.balanceMinor > 0 ? 2 : 0, background: m.estimated ? striped : POT_COLOUR }}
                  />
                  <span
                    role="tooltip"
                    className={`pointer-events-none absolute z-10 mb-2 hidden w-max rounded-lg bg-ink px-3 py-2 text-left text-xs text-page group-hover:block group-focus-visible:block ${anchor}`}
                    style={{ bottom: height }}
                  >
                    <span className="block text-sm font-medium tabular-nums">{formatMoney(m.balanceMinor)}</span>
                    <span className="block opacity-80">
                      {monthName(m.month)}
                      {i === last ? " so far" : ""}
                      {m.estimated ? ", worked back" : ""}
                    </span>
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <div className="mt-2 ml-16 flex text-xs text-muted" aria-hidden>
        {months.map((m, i) => (
          <span key={m.month} className={`min-w-0 flex-1 text-center whitespace-nowrap ${(last - i) % 2 ? "invisible @lg:visible" : ""} ${i === last ? "font-medium text-ink" : ""}`}>
            {monthShort(m.month)}
          </span>
        ))}
      </div>
    </figure>
  );
}

/** Monzo pots and Starling spaces: what is in each, its goal, and what moved this month. */
export function PotsSection({ pots: p }: { pots: Pots }) {
  return (
    <Card className="sm:p-6">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2">
        <div>
          <h2 className="text-sm font-medium">Pots</h2>
          <p className="mt-1 text-xs text-muted">Monzo pots and Starling spaces, as of your last sync</p>
        </div>
        {p.pots.length > 0 && (
          <dl className="flex gap-x-8 text-sm">
            <div>
              <dt className="text-muted">In pots</dt>
              <dd className="text-lg font-medium tabular-nums">{formatMoney(p.totalMinor)}</dd>
            </div>
            <div>
              <dt className="text-muted">This month</dt>
              <dd className="tabular-nums">
                +{formatMoney(p.inThisMonthMinor)} in · {formatMoney(p.outThisMonthMinor)} out
              </dd>
            </div>
          </dl>
        )}
      </div>

      {p.unavailable.map((u) => (
        <Notice key={u.bank} tone="warning" className="mb-4">
          {u.bank}: {u.reason}
        </Notice>
      ))}

      {p.pots.length === 0 ? (
        <p className="text-sm text-muted">No pots yet. They appear here after your next sync of Monzo or Starling.</p>
      ) : (
        <>
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted">
              <tr>
                <th className="pb-2 font-medium">Pot</th>
                <th className="pb-2 pl-3 text-right font-medium">Balance</th>
                <th className="hidden pb-2 pl-3 text-right font-medium sm:table-cell">This month</th>
              </tr>
            </thead>
            <tbody>
              {p.pots.map((pot) => (
                <tr key={pot.id} className="border-t border-line">
                  <th scope="row" className="py-3 pr-3 text-left font-normal">
                    {pot.name}
                    <span className="block text-xs text-muted">
                      {pot.account}
                      {pot.goalMinor !== null && ` · ${pct(pot.progress ?? 0)} of ${formatMoney(pot.goalMinor)} goal`}
                    </span>
                    {pot.progress !== null && (
                      <span
                        className="mt-2 block h-1 max-w-48 rounded-full bg-raised"
                        role="progressbar"
                        aria-label={`${pot.name} goal`}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={Math.round(pot.progress * 100)}
                      >
                        <span className="block h-1 rounded-full" style={{ width: pct(pot.progress), background: POT_COLOUR }} />
                      </span>
                    )}
                  </th>
                  <td className="py-3 pl-3 text-right align-top tabular-nums">
                    {formatMoney(pot.balanceMinor, pot.currency)}
                    <span className="block text-xs text-muted sm:hidden">
                      +{formatMoney(pot.inMinor)} / −{formatMoney(pot.outMinor)}
                    </span>
                  </td>
                  <td className="hidden py-3 pl-3 text-right align-top text-muted tabular-nums sm:table-cell">
                    +{formatMoney(pot.inMinor)} in · {formatMoney(pot.outMinor)} out
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {p.months.length > 1 && (
            <div className="mt-6 border-t border-line pt-6">
              <PotsChart months={p.months} />
              <details className="mt-4 text-sm">
                <summary className="w-fit cursor-pointer text-secondary hover:text-ink">Show as a table</summary>
                <table className="mt-3 w-full">
                  <thead className="text-left text-xs text-muted">
                    <tr>
                      <th className="pb-2 font-medium">Month end</th>
                      <th className="pb-2 pl-3 text-right font-medium">In pots</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...p.months].reverse().map((m) => (
                      <tr key={m.month} className="border-t border-line">
                        <th scope="row" className="py-2 text-left font-normal">
                          {monthName(m.month)}
                          {m.estimated && <span className="text-muted"> (worked back)</span>}
                        </th>
                        <td className="py-2 pl-3 text-right tabular-nums">{formatMoney(m.balanceMinor)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
              <p className="mt-4 text-xs text-muted">
                Balances before your first sync with pots are worked back from today&apos;s balance and your moves in and out. Interest paid inside a pot
                isn&apos;t among your transactions, so those can be a little off. From now on each sync records the real balance.
              </p>
            </div>
          )}
        </>
      )}
    </Card>
  );
}
