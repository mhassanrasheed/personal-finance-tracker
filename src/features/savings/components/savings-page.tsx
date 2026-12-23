import { Card, EmptyState, formatMoney, LeadFigure, PageHeader, SideFigure, SideFigures, SwitchLinks } from "@/components/ui";
import { SALARY_FROM_DAY, type SavingsTotals } from "@/domain/savings";
import { loadSavingsPage } from "../server/queries";
import { KeptChart } from "./kept-chart";
import { monthName, monthShortYear, rateText } from "./labels";
import { PotsSection } from "./pots-section";

const rateLine = (rate: number | null) => (rate === null ? "no income" : `${rateText(rate)} of income`);

function Average({ label, t }: { label: string; t: SavingsTotals | null }) {
  return (
    <SideFigure label={label} value={t ? formatMoney(t.avgKeptMinor) : "–"}>
      <span className="mt-1 block text-sm text-muted">{t ? `a month, ${rateLine(t.rate)}` : "no months yet"}</span>
    </SideFigure>
  );
}

/** What you keep each month after spending and money sent home. */
export async function SavingsPage({ params }: { params: Record<string, string | string[] | undefined> }) {
  const s = await loadSavingsPage(params);
  const lead = s.lead;
  return (
    <>
      <PageHeader
        title="Savings"
        description="What you keep each month: income less spending and money sent home, how much of it you invest or move into pots, and what is in your pots. Loans, moves between your own accounts and card repayments don't count."
      />
      <div className="mb-4">
        <SwitchLinks
          label="Which month salary counts in"
          scroll={false}
          options={[
            { href: "/savings", label: "Month it arrives", current: !s.salaryNextMonth },
            { href: "/savings?salary=next", label: "Month it's for", current: s.salaryNextMonth },
          ]}
        />
        <p className="mt-2 text-xs text-muted">
          {s.salaryNextMonth ? `Pay that arrives from the ${SALARY_FROM_DAY}th counts towards the next month.` : `Pay counts in the month it arrives. Paid at the end of the month for the next? Count it in the month it's for.`}
        </p>
      </div>
      {!lead ? (
        <EmptyState>No transactions in the last 12 months yet.</EmptyState>
      ) : (
        <div className="space-y-4">
          <Card className="sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-x-12 gap-y-6">
              <LeadFigure label={lead.finished ? `Kept in ${monthName(lead.month)}` : `Kept in ${monthName(lead.month)} so far`} minor={lead.keptMinor}>
                <p className="mt-2 text-sm text-muted">
                  {rateLine(lead.rate)}
                  {!lead.finished && ". The month isn't finished, so more may go out"}
                </p>
                <dl className="mt-4 grid grid-cols-3 gap-x-6 gap-y-3 text-sm">
                  <div>
                    <dt className="text-muted">In</dt>
                    <dd className="tabular-nums">{formatMoney(lead.incomeMinor)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Spent</dt>
                    <dd className="tabular-nums">{formatMoney(lead.spentMinor)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Sent home</dt>
                    <dd className="tabular-nums">{formatMoney(lead.sentHomeMinor)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Invested</dt>
                    <dd className="tabular-nums">{formatMoney(lead.investedMinor)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Into pots</dt>
                    <dd className="tabular-nums">{formatMoney(lead.intoPotsMinor)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Left in your accounts</dt>
                    <dd className="tabular-nums">{formatMoney(lead.leftMinor)}</dd>
                  </div>
                </dl>
              </LeadFigure>
              <SideFigures>
                <Average label={`Last ${s.lastTwelve?.months ?? 0} finished months`} t={s.lastTwelve} />
                <Average label={`${s.today.slice(0, 4)} so far`} t={s.yearToDate} />
                <SideFigure label={`Invested in ${s.today.slice(0, 4)}`} value={formatMoney(s.yearToDate?.investedMinor ?? 0)}>
                  <span className="mt-1 block text-sm text-muted">less anything taken out</span>
                </SideFigure>
                <SideFigure label={`Invested, last ${s.lastTwelve?.months ?? 0} months`} value={formatMoney(s.lastTwelve?.investedMinor ?? 0)}>
                  <span className="mt-1 block text-sm text-muted">{s.lastTwelve ? `${formatMoney(Math.round(s.lastTwelve.investedMinor / s.lastTwelve.months))} a month` : "no months yet"}</span>
                </SideFigure>
                {s.best && (
                  <SideFigure label="Best month" value={monthShortYear(s.best.month)}>
                    <span className="mt-1 block text-sm text-muted">
                      kept {formatMoney(s.best.keptMinor)}, {rateText(s.best.rate)}
                    </span>
                  </SideFigure>
                )}
                {s.worst && (
                  <SideFigure label="Worst month" value={monthShortYear(s.worst.month)}>
                    <span className="mt-1 block text-sm text-muted">
                      kept {formatMoney(s.worst.keptMinor)}, {rateText(s.worst.rate)}
                    </span>
                  </SideFigure>
                )}
              </SideFigures>
            </div>
          </Card>

          <Card className="sm:p-6">
            <KeptChart months={s.months} />
            <details className="mt-4 text-sm">
              <summary className="w-fit cursor-pointer text-secondary hover:text-ink">Show as a table</summary>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full">
                  <thead className="text-left text-xs text-muted">
                    <tr>
                      <th className="pb-2 font-medium">Month</th>
                      <th className="pb-2 pl-3 text-right font-medium">In</th>
                      <th className="pb-2 pl-3 text-right font-medium">Spent</th>
                      <th className="pb-2 pl-3 text-right font-medium">Sent home</th>
                      <th className="pb-2 pl-3 text-right font-medium">Kept</th>
                      <th className="pb-2 pl-3 text-right font-medium">Invested</th>
                      <th className="pb-2 pl-3 text-right font-medium">Pots</th>
                      <th className="pb-2 pl-3 text-right font-medium">Left</th>
                      <th className="pb-2 pl-3 text-right font-medium">Rate</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...s.months].reverse().map((m) => (
                      <tr key={m.month} className="border-t border-line">
                        <th scope="row" className="py-2 text-left font-normal whitespace-nowrap">
                          {monthShortYear(m.month)}
                          {!m.finished && <span className="text-muted"> so far</span>}
                        </th>
                        <td className="py-2 pl-3 text-right tabular-nums">{formatMoney(m.incomeMinor)}</td>
                        <td className="py-2 pl-3 text-right tabular-nums">{formatMoney(m.spentMinor)}</td>
                        <td className="py-2 pl-3 text-right tabular-nums">{formatMoney(m.sentHomeMinor)}</td>
                        <td className={`py-2 pl-3 text-right tabular-nums ${m.keptMinor < 0 ? "text-negative" : ""}`}>{formatMoney(m.keptMinor)}</td>
                        <td className="py-2 pl-3 text-right tabular-nums">{formatMoney(m.investedMinor)}</td>
                        <td className="py-2 pl-3 text-right tabular-nums">{formatMoney(m.intoPotsMinor)}</td>
                        <td className="py-2 pl-3 text-right tabular-nums">{formatMoney(m.leftMinor)}</td>
                        <td className="py-2 pl-3 text-right tabular-nums">{rateText(m.rate)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </Card>

          <PotsSection pots={s.pots} />
        </div>
      )}
    </>
  );
}
