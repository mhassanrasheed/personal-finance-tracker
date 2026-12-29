import Link from "next/link";
import { Card, EmptyState, formatMoney, LeadFigure, LedgerTotal, Notice, PageHeader, SideFigure, SideFigures } from "@/components/ui";
import type { NetWorthLine } from "@/domain/net-worth";
import { loadNetWorthPage } from "../server/queries";
import { EnteredValues } from "./entered-values";
import { lineHref, lineName, lineSource, monthName, signed } from "./labels";
import { NetWorthChart } from "./net-worth-chart";

function Side({ title, lines, total, empty }: { title: string; lines: NetWorthLine[]; total: number; empty: string }) {
  return (
    <section>
      <h2 className="pb-2 text-sm font-medium">{title}</h2>
      {lines.length === 0 && <p className="border-t border-line py-3 text-sm text-muted">{empty}</p>}
      <dl className="text-sm">
        {lines.map((l) => {
          const href = lineHref(l);
          return (
            <div key={`${l.kind}-${l.id}`} className="flex items-baseline justify-between gap-4 border-t border-line py-3">
              <dt className="min-w-0">
                {href ? (
                  <Link href={href} className="underline decoration-line-strong underline-offset-4 hover:decoration-ink">
                    {lineName(l)}
                  </Link>
                ) : (
                  lineName(l)
                )}
                <span className="mt-0.5 block text-xs text-muted">{lineSource(l)}</span>
              </dt>
              <dd className="shrink-0 tabular-nums">{formatMoney(Math.abs(l.valueMinor))}</dd>
            </div>
          );
        })}
        <div className="flex justify-between gap-4 border-t border-line-strong py-3 font-medium">
          <dt>Total</dt>
          <dd className="tabular-nums">{formatMoney(total)}</dd>
        </div>
      </dl>
    </section>
  );
}

const list = (names: string[]) => new Intl.ListFormat("en-GB").format(names);

/** Everything you have less everything you owe, today and at the end of each month. */
export async function NetWorthPage() {
  const d = await loadNetWorthPage();
  const nothing = d.have.length === 0 && d.owe.length === 0 && d.byHand.length === 0;
  const noInvestment = d.investments.length === 0 && d.uncountedInvestedMinor > 0;
  const waiting = d.missing.length > 0 || noInvestment;
  return (
    <>
      <PageHeader title="Net worth" description="What you have less what you owe: accounts, pots, investments and money owed to you, less cards and money you owe. Only pounds are counted." />
      <div className="space-y-4">
        {d.missing.length > 0 && (
          <Notice tone="warning">
            {list(d.missing.map((m) => m.name))} {d.missing.length === 1 ? "has" : "have"} no balance yet, so {d.missing.length === 1 ? "it isn't" : "they aren't"} counted.{" "}
            <a href="#entered" className="underline underline-offset-4">
              Enter {d.missing.length === 1 ? "it" : "them"}
            </a>
          </Notice>
        )}
        {d.uncountedInvestedMinor > 0 && (
          <Notice tone="warning">
            You&apos;ve paid {formatMoney(d.uncountedInvestedMinor)} into investments that {noInvestment ? "have no value here yet, so they aren't counted" : "don't match any name below, so it isn't added to one"}.{" "}
            <a href="#entered" className="underline underline-offset-4">
              Enter what they&apos;re worth
            </a>
          </Notice>
        )}
        {d.potsUnavailable.map((u) => (
          <Notice key={u.bank} tone="warning">
            {u.bank} pots can&apos;t be read, so any you have there are missing or out of date. {u.reason}
          </Notice>
        ))}

        {nothing ? (
          <EmptyState>Nothing to add up yet. Connect a bank or import a file first, or add an investment below.</EmptyState>
        ) : (
          <>
            <Card className="sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-x-12 gap-y-6">
                <LeadFigure label={waiting ? "Net worth, from what is known so far" : "Net worth today"} minor={d.totalMinor}>
                  <p className="mt-2 text-sm text-muted tabular-nums">
                    {formatMoney(d.haveMinor)} you have, less {formatMoney(d.oweMinor)} you owe
                  </p>
                </LeadFigure>
                {(d.thisMonthMinor !== null || d.longer) && (
                  <SideFigures>
                    {d.thisMonthMinor !== null && (
                      <SideFigure label="This month so far" value={signed(d.thisMonthMinor)}>
                        <span className="mt-1 block text-sm text-muted">since the end of last month</span>
                      </SideFigure>
                    )}
                    {d.longer && (
                      <SideFigure label={d.longer.months === 12 ? "Last 12 months" : `Since ${monthName(d.longer.since)}`} value={signed(d.longer.changeMinor)}>
                        <span className="mt-1 block text-sm text-muted">{signed(Math.round(d.longer.changeMinor / d.longer.months))} a month</span>
                      </SideFigure>
                    )}
                  </SideFigures>
                )}
              </div>
            </Card>

            <Card className="sm:p-6">
              {d.months.length > 1 ? (
                <>
                  <NetWorthChart months={d.months} />
                  <p className="mt-4 max-w-2xl text-xs text-muted">
                    Starts with the first month that has transactions for every account. Earlier balances are worked back from later ones and your
                    transactions. An investment&apos;s growth isn&apos;t known before the first value you enter, so only what you paid in changes it until then.
                  </p>
                </>
              ) : (
                <>
                  <h2 className="text-sm font-medium">Net worth at the end of each month</h2>
                  <p className="mt-1 text-sm text-muted">
                    {waiting ? "The history appears once everything above has a value. Without it, money moved there would look like a loss." : "The history appears after your first full month of transactions."}
                  </p>
                </>
              )}
            </Card>

            <Card className="sm:p-6">
              <div className="grid gap-x-12 gap-y-8 lg:grid-cols-2">
                <Side title="What you have" lines={d.have} total={d.haveMinor} empty="Nothing counted yet." />
                <Side title="What you owe" lines={d.owe} total={d.oweMinor} empty="Nothing owed." />
              </div>
              <dl className="mt-6">
                <LedgerTotal label="Net worth" value={formatMoney(d.totalMinor)} />
              </dl>
              {d.otherCurrencies.length > 0 && (
                <p className="mt-4 text-xs text-muted">Not counted, in other currencies: {list(d.otherCurrencies.map((o) => `${o.name} ${formatMoney(o.minor, o.currency)}`))}</p>
              )}
            </Card>
          </>
        )}

        <EnteredValues data={d} />
      </div>
    </>
  );
}
