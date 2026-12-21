import { Download } from "lucide-react";
import Link from "next/link";
import { buttonClass, Card, formatMoney, LeadFigure, Notice, PageHeader, SideFigure, SideFigures, SwitchLinks } from "@/components/ui";
import type { Line, TaxYearSummary } from "@/domain/tax-year";
import { KeptChart } from "@/features/savings";
import { chosenYear, loadTaxYearPage } from "../server/queries";

const dayFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const day = (d: string) => dayFormat.format(new Date(`${d}T00:00:00Z`));
const pct = (x: number | null) => (x === null ? "–" : `${Math.round(x * 100)}%`);
const th = "pb-2 pl-3 text-right font-medium";
const linkClass = "underline decoration-line-strong underline-offset-4 transition-colors hover:text-accent hover:decoration-current";

/** The Transactions page listing the rows behind one of the year's figures, which add up to it. */
const transactionsFor = (s: TaxYearSummary, figure: string) => `/transactions?from=${s.year.from}&to=${s.through}&figure=${figure}`;

/** A figure that opens the transactions behind it. */
function FigureLink({ s, figure, children, className = "" }: { s: TaxYearSummary; figure: string; children: React.ReactNode; className?: string }) {
  return (
    <Link href={transactionsFor(s, figure)} className={`${linkClass} ${className}`}>
      {children}
    </Link>
  );
}
const td = "py-2 pl-3 text-right tabular-nums";

function change(now: number, before: number | undefined) {
  if (before === undefined) return null;
  if (before === 0) return now === 0 ? "the same as" : null;
  const c = (now - before) / Math.abs(before);
  return `${c >= 0 ? "+" : "−"}${Math.abs(Math.round(c * 100))}% vs`;
}

/** Lines with a small bar each, scaled to the largest line. */
function Breakdown({
  s,
  figure,
  title,
  lines,
  total,
  totalLabel = "Total",
  children,
}: {
  s: TaxYearSummary;
  figure: string;
  title: string;
  lines: Line[];
  total: number;
  totalLabel?: string;
  children?: React.ReactNode;
}) {
  const most = Math.max(1, ...lines.map((l) => Math.abs(l.minor)));
  return (
    <Card className="sm:p-6">
      <h2 className="mb-1 text-sm font-medium">{title}</h2>
      <p className="mb-4 text-xs text-muted">Select a line to see its transactions</p>
      {lines.length === 0 ? (
        <p className="text-sm text-muted">Nothing recorded.</p>
      ) : (
        <table className="w-full text-sm">
          <tbody>
            {lines.map((l) => (
              <tr key={l.key} className="border-t border-line first:border-t-0">
                <th scope="row" className="py-2 pr-3 text-left font-normal">
                  <FigureLink s={s} figure={l.figure}>
                    {l.label}
                  </FigureLink>
                  <span className="mt-1 block h-1 rounded-full bg-raised" aria-hidden>
                    <span className="block h-1 rounded-full bg-accent" style={{ width: `${(Math.abs(l.minor) / most) * 100}%` }} />
                  </span>
                </th>
                <td className={`${td} align-top`}>{formatMoney(l.minor)}</td>
                <td className="w-12 py-2 pl-3 text-right align-top text-xs text-muted tabular-nums">{total > 0 ? pct(l.minor / total) : ""}</td>
              </tr>
            ))}
            <tr className="border-t border-line-strong">
              <th scope="row" className="py-2 text-left font-medium">
                <FigureLink s={s} figure={figure}>
                  {totalLabel}
                </FigureLink>
              </th>
              <td className={`${td} font-medium`}>{formatMoney(total)}</td>
              <td />
            </tr>
          </tbody>
        </table>
      )}
      {children}
    </Card>
  );
}

const ROWS: { label: string; value: (s: TaxYearSummary) => string; figure?: string }[] = [
  { label: "Income", value: (s) => formatMoney(s.income.totalMinor), figure: "income" },
  { label: "Spending", value: (s) => formatMoney(s.spending.totalMinor), figure: "spending" },
  { label: "Sent home", value: (s) => formatMoney(s.sentHome.totalMinor), figure: "sent-home" },
  { label: "Kept", value: (s) => formatMoney(s.keptMinor) },
  { label: "Savings rate", value: (s) => pct(s.rate) },
  { label: "Invested", value: (s) => formatMoney(s.investedMinor), figure: "invested" },
  { label: "Transfers home recorded", value: (s) => formatMoney(s.recordedTransfersMinor) },
  { label: "Bank history", value: (s) => `${pct(s.coverage.share)} of days` },
];

/** One UK tax year (6 April to 5 April) from your records: income, spending, money sent home and what you kept. */
export async function TaxYearPage({ params }: { params: Record<string, string | string[] | undefined> }) {
  const t = await loadTaxYearPage(chosenYear(params));
  const s = t.selected;
  const before = t.lastYearSoFar;
  const previousFull = t.all.find((y) => y.year.start === s.year.start - 1);
  const compareTo = before ?? (s.soFar ? null : previousFull) ?? null;
  const compareLabel =
    (before ? `${before.year.label} up to ${day(before.through)}` : compareTo ? `all of ${compareTo.year.label}` : "") +
    (compareTo && compareTo.coverage.share < 1 ? ", with bank history missing" : "");
  const vs = (now: number, pick: (x: TaxYearSummary) => number) => {
    if (compareTo && compareTo.coverage.bankDays === 0) return `no bank history for ${compareTo.year.label} to compare with`;
    const c = compareTo ? change(now, pick(compareTo)) : null;
    return c ? `${c} ${formatMoney(pick(compareTo!))} in ${compareLabel}` : compareTo ? `${formatMoney(pick(compareTo))} in ${compareLabel}` : "nothing to compare with";
  };

  return (
    <>
      <PageHeader title="Tax year" description="Income, spending, money sent home and what you kept, for each UK tax year from 6 April to 5 April. A summary of your records, not tax advice." />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        {t.years.length > 1 ? (
          <SwitchLinks
            label="Tax year"
            scroll={false}
            options={t.years.map((y, i) => ({ href: i === 0 ? "/tax-year" : `/tax-year?year=${y.start}`, label: y.label, current: y.start === s.year.start }))}
          />
        ) : (
          <span />
        )}
        <a href={`/api/tax-year/export?year=${s.year.start}`} className={buttonClass({ variant: "secondary", size: "sm" })} download>
          <Download className="size-4" strokeWidth={1.5} aria-hidden />
          Export CSV
        </a>
      </div>

      {s.coverage.share < 1 && (
        <Notice tone="warning" className="mb-4">
          {s.coverage.bankDays === 0
            ? `Your bank history doesn't reach ${s.year.label}, so income, spending and savings are missing.`
            : `Your bank history covers ${pct(s.coverage.share)} of ${s.year.label}${s.soFar ? " so far" : ""}, from ${day(s.coverage.bankFrom!)}: income, spending and savings before then are missing.`}
          {s.coverage.transfersRecorded && " Transfers home recorded on Remittances are shown for the whole year."}
        </Notice>
      )}

      <div className="space-y-4">
        <Card className="sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-x-12 gap-y-6">
            <LeadFigure label={`Kept in ${s.year.label}${s.soFar ? " so far" : ""}`} minor={s.keptMinor}>
              <p className="mt-2 text-sm text-muted">
                {s.rate === null ? "No income recorded" : `${pct(s.rate)} of income`}
                {s.soFar && `, ${day(s.year.from)} to ${day(s.through)}`}
              </p>
              <dl className="mt-4 grid grid-cols-3 gap-x-6 gap-y-3 text-sm">
                <div>
                  <dt className="text-muted">In</dt>
                  <dd className="tabular-nums">
                    <FigureLink s={s} figure="income">
                      {formatMoney(s.income.totalMinor)}
                    </FigureLink>
                  </dd>
                </div>
                <div>
                  <dt className="text-muted">Spent</dt>
                  <dd className="tabular-nums">
                    <FigureLink s={s} figure="spending">
                      {formatMoney(s.spending.totalMinor)}
                    </FigureLink>
                  </dd>
                </div>
                <div>
                  <dt className="text-muted">Sent home</dt>
                  <dd className="tabular-nums">
                    <FigureLink s={s} figure="sent-home">
                      {formatMoney(s.sentHome.totalMinor)}
                    </FigureLink>
                  </dd>
                </div>
                <div>
                  <dt className="text-muted">Invested</dt>
                  <dd className="tabular-nums">
                    <FigureLink s={s} figure="invested">
                      {formatMoney(s.investedMinor)}
                    </FigureLink>
                  </dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-muted">Interest received</dt>
                  <dd className="tabular-nums">
                    <FigureLink s={s} figure="income.interest">
                      {formatMoney(s.interestMinor)}
                    </FigureLink>
                  </dd>
                </div>
              </dl>
            </LeadFigure>
            <SideFigures>
              <SideFigure label="Income" value={formatMoney(s.income.totalMinor)}>
                <span className="mt-1 block text-sm text-muted">{vs(s.income.totalMinor, (x) => x.income.totalMinor)}</span>
              </SideFigure>
              <SideFigure label="Spending" value={formatMoney(s.spending.totalMinor)}>
                <span className="mt-1 block text-sm text-muted">{vs(s.spending.totalMinor, (x) => x.spending.totalMinor)}</span>
              </SideFigure>
              <SideFigure label="Sent home" value={formatMoney(s.sentHome.totalMinor)}>
                <span className="mt-1 block text-sm text-muted">{vs(s.sentHome.totalMinor, (x) => x.sentHome.totalMinor)}</span>
              </SideFigure>
              <SideFigure label="Kept" value={formatMoney(s.keptMinor)}>
                <span className="mt-1 block text-sm text-muted">{vs(s.keptMinor, (x) => x.keptMinor)}</span>
              </SideFigure>
            </SideFigures>
          </div>
        </Card>

        <Card className="sm:p-6">
          <KeptChart months={s.months} />
          <p className="mt-4 text-xs text-muted">Tax months run from the 6th: “Apr” is 6 April to 5 May.</p>
        </Card>

        <div className="grid gap-4 lg:grid-cols-2">
          <Breakdown s={s} figure="income" title="Income" lines={s.income.lines} total={s.income.totalMinor} />
          <Breakdown s={s} figure="sent-home" title="Sent home" lines={s.sentHome.byPurpose} total={s.sentHome.totalMinor} totalLabel="Total, loans left out">
            <p className="mt-4 text-xs text-muted">
              <FigureLink s={s} figure="loans-abroad">
                Loans sent abroad
              </FigureLink>
              : {formatMoney(s.sentHome.loansAbroadMinor)}, counted under loans, not here. Transfers recorded on Remittances this year:{" "}
              {formatMoney(s.recordedTransfersMinor)} in {s.recordedTransfers}, all purposes, fees included.
            </p>
          </Breakdown>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <Breakdown s={s} figure="spending" title="Spending by category" lines={s.spending.byCategory} total={s.spending.totalMinor} />
          <Card className="sm:p-6">
            <h2 className="mb-4 text-sm font-medium">Loans, in pounds</h2>
            <dl className="grid grid-cols-3 gap-4 text-sm">
              <div>
                <dt className="text-muted">Money out</dt>
                <dd className="tabular-nums">{formatMoney(s.loans.outMinor)}</dd>
                <dd className="text-xs text-muted">lent, or paying back</dd>
              </div>
              <div>
                <dt className="text-muted">Money in</dt>
                <dd className="tabular-nums">{formatMoney(s.loans.inMinor)}</dd>
                <dd className="text-xs text-muted">paid back, or borrowed</dd>
              </div>
              <div>
                <dt className="text-muted">Net</dt>
                <dd className="tabular-nums">{formatMoney(s.loans.netMinor)}</dd>
                <dd className="text-xs text-muted">{s.loans.netMinor >= 0 ? "more went out" : "more came in"}</dd>
              </div>
            </dl>
            <p className="mt-4 text-xs text-muted">
              As on the{" "}
              <Link href="/loans" className={linkClass}>
                Loans page
              </Link>
              , where each payment is listed by person. Loans never count as income, spending or sent home.
            </p>
          </Card>
        </div>

        {t.all.length > 1 && (
          <Card className="sm:p-6">
            <h2 className="mb-4 text-sm font-medium">Year by year</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted">
                  <tr>
                    <th className="pb-2 font-medium" />
                    {t.all.map((y) => (
                      <th key={y.year.start} className={`${th} whitespace-nowrap ${y.year.start === s.year.start ? "text-ink" : ""}`}>
                        {y.year.label}
                        {y.soFar && <span className="block font-normal">so far</span>}
                        {!y.soFar && y.coverage.share < 1 && <span className="block font-normal">partial</span>}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {ROWS.map((r) => (
                    <tr key={r.label} className="border-t border-line">
                      <th scope="row" className="py-2 text-left font-normal whitespace-nowrap">
                        {r.label}
                      </th>
                      {t.all.map((y) => (
                        <td key={y.year.start} className={`${td} whitespace-nowrap`}>
                          {r.figure ? (
                            <FigureLink s={y} figure={r.figure}>
                              {r.value(y)}
                            </FigureLink>
                          ) : (
                            r.value(y)
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}
        <p className="text-xs text-muted">A summary of your records, not tax advice. Nothing here is worked out the way HMRC would.</p>
      </div>
    </>
  );
}
