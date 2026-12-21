import { Card, EmptyState, formatMoney, LeadFigure, PageHeader, SideFigure, SideFigures } from "@/components/ui";
import type { CardSummary } from "@/domain/cards";
import { loadCardsPage } from "../server/queries";
import { BalanceChart } from "./balance-chart";
import { dayName, forecastText, monthName } from "./labels";
import { StatementForm } from "./statement-form";
import { WhatIf } from "./what-if";

const SOURCE: Record<CardSummary["source"], (s: CardSummary) => string> = {
  bank: (s) => `Balance from ${s.card.institution}, with anything since added`,
  statement: (s) => `From your statement balance on ${dayName(s.since!)}, with transactions since`,
  history: (s) => `Added up from every transaction since ${dayName(s.since!)}, taking nothing as owed before. Enter a statement balance to be sure.`,
};

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2 text-sm">
      <dt className="text-secondary">{label}</dt>
      <dd className="text-right whitespace-nowrap tabular-nums">{children}</dd>
    </div>
  );
}

function CardPanel({ s, today }: { s: CardSummary; today: string }) {
  const money = (minor: number) => formatMoney(minor, s.card.currency);
  const month = s.asOf.slice(0, 7);
  return (
    <Card className="space-y-6 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-x-12 gap-y-4">
        <div>
          <h2 className="font-medium">{s.card.name}</h2>
          <p className="text-sm text-muted">{s.card.institution}</p>
          <p className="mt-3 text-3xl leading-none font-medium tracking-tight tabular-nums">{s.owedMinor < 0 ? `${money(-s.owedMinor)} in credit` : money(s.owedMinor)}</p>
          <p className="mt-2 text-sm text-muted">
            Owed on {dayName(s.asOf)}. {SOURCE[s.source](s)}
          </p>
        </div>
        <div className="max-w-xs text-sm sm:text-right">
          <p className={`font-medium ${s.forecast.status === "not-clearing" ? "text-warning" : s.forecast.status === "cleared" ? "text-positive" : ""}`}>{forecastText(s.forecast)}</p>
          {s.forecast.status === "not-clearing" && <p className="mt-1 text-muted">You put more on it each month than you pay off</p>}
          {s.forecast.status === "clearing" && <p className="mt-1 text-muted">At your usual repayments and spending</p>}
        </div>
      </div>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <dl className="divide-y divide-line self-start">
          <Fact label="Last repayment">{s.lastRepayment ? `${money(s.lastRepayment.amountMinor)} on ${dayName(s.lastRepayment.date)}` : "None found"}</Fact>
          {s.averagedMonths > 0 && (
            <>
              <Fact label={`Repaid a month, last ${s.averagedMonths} ${s.averagedMonths === 1 ? "month" : "months"}`}>{money(s.avgRepaymentMinor)}</Fact>
              <Fact label="New spending a month, less refunds">{money(s.avgNewSpendingMinor)}</Fact>
            </>
          )}
          {s.interestMinor > 0 && <Fact label="Interest and fees, last 12 months">{money(s.interestMinor)}</Fact>}
          <Fact label="Repayments found">{s.repaymentCount}</Fact>
        </dl>
        <BalanceChart name={s.card.name} history={s.history} currency={s.card.currency} />
      </div>

      {s.owedMinor > 0 && <WhatIf owedMinor={s.owedMinor} newSpendingMinor={Math.max(0, s.avgNewSpendingMinor)} from={month} currency={s.card.currency} />}

      {s.source !== "bank" && (
        <details className="border-t border-line pt-4">
          <summary className="w-fit cursor-pointer text-sm text-secondary hover:text-ink">{s.source === "statement" ? "Change the statement balance" : "Set the balance from a statement"}</summary>
          <p className="mt-2 mb-3 text-sm text-muted">What your latest statement says you owed, and its date. Transactions after it are added on.</p>
          <StatementForm accountId={s.card.id} today={today} hasStatement={s.source === "statement"} />
        </details>
      )}
    </Card>
  );
}

/** What you owe on each card, and when it will be paid off at the rate you are going. */
export async function CardsPage() {
  const { cards, totalOwedMinor, allClearBy, today } = await loadCardsPage();
  const owing = cards.filter((c) => c.owedMinor > 0).length;
  return (
    <>
      <PageHeader title="Cards" description="What you owe on each card, and when it will be paid off at the rate you're going. Repayments are moves between your own accounts, so they never count as spending." />
      {cards.length === 0 ? (
        <EmptyState>No credit cards or Flex accounts yet. They show up here once you connect or import one.</EmptyState>
      ) : (
        <div className="space-y-4">
          <Card className="sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-x-12 gap-y-6">
              <LeadFigure label="Owed across your cards" minor={totalOwedMinor}>
                <p className="mt-2 text-sm text-muted">
                  On {owing} of {cards.length} {cards.length === 1 ? "card" : "cards"}
                </p>
              </LeadFigure>
              <SideFigures>
                <SideFigure label="All cleared by" value={owing === 0 ? "Cleared" : allClearBy ? monthName(allClearBy) : "Not at this rate"}>
                  <span className="mt-1 block text-sm text-muted">{owing === 0 ? "nothing owed" : "at your usual repayments"}</span>
                </SideFigure>
              </SideFigures>
            </div>
          </Card>
          {cards.map((s) => (
            <CardPanel key={s.card.id} s={s} today={today} />
          ))}
        </div>
      )}
    </>
  );
}
