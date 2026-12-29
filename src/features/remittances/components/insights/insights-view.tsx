import Link from "next/link";
import { Card, EmptyState, formatMoney, LeadFigure, SideFigure, SideFigures } from "@/components/ui";
import { type HomeExpenses, PURPOSE_LABELS, type RemittanceInsights, type RemittanceView, TOP_RECIPIENTS, totalPaidMinor } from "@/domain/remittances";
import { formatDate, transfers } from "../format";
import { HomeExpensesSection } from "./home-expenses";
import { change, monthShortYear, ordinal, percent, rateText } from "./labels";
import { PurposeChart, PurposeLegend, usedPurposes } from "./purpose-chart";
import { PURPOSE_COLOUR } from "./purpose-colours";
import { RateChart } from "./rate-chart";

const th = "pb-2 pl-3 text-right font-medium";
const td = "py-2 pl-3 text-right tabular-nums";
const rowHead = "py-2 text-left font-normal whitespace-nowrap";

function Table({ children }: { children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">{children}</table>
    </div>
  );
}

function ShowTable({ children }: { children: React.ReactNode }) {
  return (
    <details className="mt-4 text-sm">
      <summary className="w-fit cursor-pointer text-secondary hover:text-ink">Show as a table</summary>
      <div className="mt-3">{children}</div>
    </details>
  );
}

/** Trends in what you send home: by month and purpose, by year, to whom, at what rate and as a share of income. */
export function InsightsView({ s, home, view }: { s: RemittanceInsights; home: HomeExpenses; view: RemittanceView }) {
  if (s.total === 0) return <EmptyState>No transfers recorded yet. Import a LemFi statement on the Transfers tab to see trends.</EmptyState>;
  const ytd = s.yearToDate;
  const before = Number(ytd.year) - 1;
  const thisYear = s.years.find((y) => y.key === ytd.year);
  const incomeYear = s.income.years.find((y) => y.key === ytd.year);
  const top = s.recipients.slice(0, TOP_RECIPIENTS);
  const recipientYears = [...new Set(top.flatMap((r) => r.byYear.map((y) => y.year)))].sort().reverse().slice(0, 3);

  return (
    <div className="space-y-4">
      <Card className="sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-x-12 gap-y-6">
          <LeadFigure label={`Sent in ${ytd.year} so far`} minor={ytd.paidMinor}>
            <p className="mt-2 text-sm text-muted">
              {ytd.change === null ? (
                `Nothing sent by this point in ${before}`
              ) : (
                <>
                  <span className="font-medium text-ink">{change(ytd.change)}</span> vs {formatMoney(ytd.previousSoFarMinor)} by this point in {before}
                </>
              )}
              <span className="block">
                {transfers(ytd.count)}, fees included
                {ytd.previousMinor > 0 && `. ${formatMoney(ytd.previousMinor)} in all of ${before}`}
              </span>
            </p>
          </LeadFigure>
          <SideFigures>
            <SideFigure label="Sent home, loans left out" value={formatMoney(thisYear?.sentHomeMinor ?? 0)}>
              <span className="mt-1 block text-sm text-muted">as on the Overview and Savings</span>
            </SideFigure>
            <SideFigure label="Share of your income" value={percent(incomeYear?.share ?? null)}>
              <span className="mt-1 block text-sm text-muted">{incomeYear ? `sent home in ${ytd.year}, from bank payments` : "no income this year yet"}</span>
            </SideFigure>
            {s.habits && (
              <>
                <SideFigure label="Typical transfer" value={formatMoney(s.habits.medianMinor)}>
                  <span className="mt-1 block text-sm text-muted">median; {formatMoney(s.habits.averageMinor)} on average</span>
                </SideFigure>
                <SideFigure label="How often" value={`${s.habits.perMonth} a month`}>
                  <span className="mt-1 block text-sm text-muted">
                    most often the {ordinal(s.habits.busiestDays[0])} to {ordinal(s.habits.busiestDays[1])}
                  </span>
                </SideFigure>
              </>
            )}
          </SideFigures>
        </div>
      </Card>

      <Card className="sm:p-6">
        <PurposeChart months={s.months} />
        <p className="mt-4 text-xs text-muted">Loans are shown here but aren&apos;t counted as sent home on the Overview or Savings.</p>
        <ShowTable>
          <Table>
            <thead className="text-left text-xs text-muted">
              <tr>
                <th className="pb-2 font-medium">Month</th>
                {usedPurposes(s.months).map((p) => (
                  <th key={p} className={th}>
                    {PURPOSE_LABELS[p]}
                  </th>
                ))}
                <th className={th}>Total</th>
              </tr>
            </thead>
            <tbody>
              {[...s.months].reverse().map((m) => (
                <tr key={m.key} className="border-t border-line">
                  <th scope="row" className={rowHead}>
                    {monthShortYear(m.key)}
                  </th>
                  {usedPurposes(s.months).map((p) => (
                    <td key={p} className={td}>
                      {formatMoney(m.byPurpose[p])}
                    </td>
                  ))}
                  <td className={`${td} font-medium`}>{formatMoney(m.paidMinor)}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        </ShowTable>
      </Card>

      <Card className="sm:p-6">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
          <h2 className="text-sm font-medium">Each year</h2>
          <PurposeLegend periods={s.years} />
        </div>
        <Table>
          <thead className="text-left text-xs text-muted">
            <tr>
              <th className="pb-2 font-medium">Year</th>
              <th className="pb-2 pl-3 font-medium">By purpose</th>
              <th className={th}>Transfers</th>
              <th className={th}>Sent</th>
              <th className={th}>Change</th>
              <th className={th}>Loans</th>
              <th className={th}>Fees</th>
            </tr>
          </thead>
          <tbody>
            {s.years.map((y) => (
              <tr key={y.key} className="border-t border-line">
                <th scope="row" className={rowHead}>
                  {y.key}
                  {y.key === ytd.year && <span className="text-muted"> so far</span>}
                </th>
                <td className="py-2 pl-3">
                  <span className="flex h-2 min-w-24 gap-0.5 overflow-hidden rounded-xs" title={usedPurposes([y]).map((p) => `${PURPOSE_LABELS[p]} ${formatMoney(y.byPurpose[p])}`).join(", ")}>
                    {usedPurposes([y]).map((p) => (
                      <span key={p} style={{ flexGrow: y.byPurpose[p], background: PURPOSE_COLOUR[p] }} />
                    ))}
                  </span>
                </td>
                <td className={td}>{y.count}</td>
                <td className={`${td} font-medium`}>{formatMoney(y.paidMinor)}</td>
                <td className={td}>{y.key === ytd.year ? "–" : change(y.change)}</td>
                <td className={td}>{formatMoney(y.byPurpose.loan)}</td>
                <td className={td}>
                  {formatMoney(y.feeMinor)}
                  {y.feeMinor > 0 && <span className="text-muted"> · {percent(y.feeShare, 1)}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
        <ShowTable>
          <Table>
            <thead className="text-left text-xs text-muted">
              <tr>
                <th className="pb-2 font-medium">Year</th>
                {usedPurposes(s.years).map((p) => (
                  <th key={p} className={th}>
                    {PURPOSE_LABELS[p]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {s.years.map((y) => (
                <tr key={y.key} className="border-t border-line">
                  <th scope="row" className={rowHead}>
                    {y.key}
                  </th>
                  {usedPurposes(s.years).map((p) => (
                    <td key={p} className={td}>
                      {formatMoney(y.byPurpose[p])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </Table>
        </ShowTable>
        <p className="mt-4 text-xs text-muted">
          {s.fees.withFee === 0
            ? "No fees are recorded separately: LemFi's statement shows what you paid with the fee included."
            : `Fees are recorded for ${transfers(s.fees.withFee)}; LemFi's statement includes the fee without showing it.`}
          {s.fees.cheapest && s.fees.dearest && ` Lowest fees in ${monthShortYear(s.fees.cheapest.month)} (${percent(s.fees.cheapest.feeShare, 1)}), highest in ${monthShortYear(s.fees.dearest.month)} (${percent(s.fees.dearest.feeShare, 1)}).`}
        </p>
      </Card>

      <HomeExpensesSection home={home} view={view} />

      <Card className="sm:p-6">
          <h2 className="mb-4 text-sm font-medium">Who you send to</h2>
          <Table>
            <thead className="text-left text-xs text-muted">
              <tr>
                <th className="pb-2 font-medium">Recipient</th>
                {recipientYears.map((y) => (
                  <th key={y} className={th}>
                    {y}
                  </th>
                ))}
                <th className={th}>All</th>
              </tr>
            </thead>
            <tbody>
              {top.map((r) => (
                <tr key={r.key} className="border-t border-line">
                  <th scope="row" className="py-2 text-left font-normal">
                    <span className="flex items-center gap-2">
                      <span className="size-2 shrink-0 rounded-xs" style={{ background: PURPOSE_COLOUR[r.mainPurpose] }} title={`Mostly ${PURPOSE_LABELS[r.mainPurpose]}`} aria-hidden />
                      <span className="whitespace-nowrap">
                        {r.name}
                        <span className="block text-xs text-muted">
                          {transfers(r.count)} · mostly {PURPOSE_LABELS[r.mainPurpose].toLowerCase()}
                        </span>
                      </span>
                    </span>
                  </th>
                  {recipientYears.map((y) => (
                    <td key={y} className={td}>
                      {formatMoney(r.byYear.find((b) => b.year === y)?.paidMinor ?? 0)}
                    </td>
                  ))}
                  <td className={`${td} font-medium`}>{formatMoney(r.paidMinor)}</td>
                </tr>
              ))}
            </tbody>
          </Table>
          <p className="mt-4 text-xs text-muted">
            {s.recipients.length} recipient{s.recipients.length === 1 ? "" : "s"} in all. Names you merged on the Loans page count as one person.
          </p>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="sm:p-6">
          <h2 className="mb-4 text-sm font-medium">Biggest transfers</h2>
          <Table>
            <thead className="text-left text-xs text-muted">
              <tr>
                <th className="pb-2 font-medium">Date</th>
                <th className="pb-2 pl-3 font-medium">Purpose</th>
                <th className={th}>Paid</th>
              </tr>
            </thead>
            <tbody>
              {s.biggest.map((r) => (
                <tr key={r.id} className="border-t border-line">
                  <th scope="row" className={rowHead}>
                    {formatDate(r.sentOn)}
                  </th>
                  <td className="py-2 pl-3">
                    <span className="flex items-center gap-2">
                      <span className="size-2 shrink-0 rounded-xs" style={{ background: PURPOSE_COLOUR[r.purpose] }} aria-hidden />
                      {PURPOSE_LABELS[r.purpose]}
                    </span>
                  </td>
                  <td className={`${td} font-medium`}>{formatMoney(totalPaidMinor(r))}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>

        <Card className="sm:p-6">
          <h2 className="mb-4 text-sm font-medium">Share of your income sent home</h2>
          {s.income.months.length === 0 ? (
            <p className="text-sm text-muted">No income recorded in the last 12 months.</p>
          ) : (
            <Table>
              <thead className="text-left text-xs text-muted">
                <tr>
                  <th className="pb-2 font-medium">Month</th>
                  <th className={th}>Income</th>
                  <th className={th}>Sent home</th>
                  <th className={th}>Share</th>
                </tr>
              </thead>
              <tbody>
                {[...s.income.months].reverse().map((m) => (
                  <tr key={m.key} className="border-t border-line">
                    <th scope="row" className={rowHead}>
                      {monthShortYear(m.key)}
                    </th>
                    <td className={td}>{formatMoney(m.incomeMinor)}</td>
                    <td className={td}>{formatMoney(m.sentHomeMinor)}</td>
                    <td className={`${td} font-medium`}>{percent(m.share)}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
          <p className="mt-4 text-xs text-muted">Counted as on Savings: income and money sent home from your bank payments, loans left out.</p>
        </Card>
      </div>

      <Card className="sm:p-6">
        {s.rates.months.length > 0 ? (
            <>
              <RateChart months={s.rates.months} />
              <dl className="mt-4 grid grid-cols-2 gap-4 text-sm">
                {s.rates.best && (
                  <div>
                    <dt className="text-muted">Best rate</dt>
                    <dd className="tabular-nums">{rateText(s.rates.best.rate)}</dd>
                    <dd className="text-xs text-muted">{formatDate(s.rates.best.sentOn)}</dd>
                  </div>
                )}
                {s.rates.worst && (
                  <div>
                    <dt className="text-muted">Worst rate</dt>
                    <dd className="tabular-nums">{rateText(s.rates.worst.rate)}</dd>
                    <dd className="text-xs text-muted">{formatDate(s.rates.worst.sentOn)}</dd>
                  </div>
                )}
              </dl>
            </>
          ) : (
            <h2 className="text-sm font-medium">Rupees for each pound</h2>
          )}
          <p className="mt-4 text-xs text-muted">
            {s.rates.unknown === 0 ? (
              "Every transfer has the rupees received."
            ) : (
              <>
                {`${transfers(s.rates.unknown)} of ${s.total} ${s.rates.unknown === 1 ? "has" : "have"} no rupees received entered and ${s.rates.unknown === 1 ? "is" : "are"} left out. LemFi's statement doesn't show them.`}{" "}
                <Link href="/remittances/rupees" className="text-accent hover:underline">
                  Enter the rupees
                </Link>
              </>
            )}
          </p>
      </Card>
    </div>
  );
}
