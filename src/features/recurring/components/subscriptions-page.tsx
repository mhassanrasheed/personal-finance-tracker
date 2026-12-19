import Link from "next/link";
import { Card, cardClass, EmptyState, formatMoney, LeadFigure, LedgerSection, PageHeader, SideFigure, SideFigures } from "@/components/ui";
import type { RecurringItem, RecurringPayment, UpcomingPayment } from "@/domain/recurring";
import { loadSubscriptions } from "../server/queries";
import { formatDate, formatDay } from "./format";
import { RecurringRow } from "./recurring-row";

const rows = (items: RecurringItem[]) => items.map((i) => <RecurringRow key={i.id} item={i} />);

/** A list folded away under its name. */
function Folded({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details className={`overflow-hidden ${cardClass}`}>
      <summary className="cursor-pointer px-4 py-3 text-sm text-secondary hover:text-ink sm:px-5">{title}</summary>
      <ul className="divide-y divide-line border-t border-line">{children}</ul>
    </details>
  );
}

function Upcoming({ payments, totalMinor }: { payments: UpcomingPayment[]; totalMinor: number }) {
  return (
    <div className={`overflow-hidden ${cardClass}`}>
      <LedgerSection id="upcoming" title="Coming up in the next 30 days" totalLabel="Total" total={formatMoney(totalMinor)}>
        {payments.map(({ item: i, date, overdue }) => (
          <li key={`${i.id}-${date}`} className="grid grid-cols-[3.5rem_minmax(0,1fr)_auto] items-baseline gap-x-3 px-4 py-2.5 text-sm sm:px-5">
            <span className="text-muted tabular-nums">{formatDay(date)}</span>
            <span className="min-w-0 break-words">
              {i.name}
              {overdue && <span className="text-muted"> · any day now</span>}
            </span>
            <span className="text-right tabular-nums">{formatMoney(i.amountMinor)}</span>
          </li>
        ))}
      </LedgerSection>
    </div>
  );
}

function NoPattern({ payments }: { payments: RecurringPayment[] }) {
  return (
    <Folded title={`Filed under Subscriptions, not repeating yet (${payments.length})`}>
      {payments.map((p) => (
        <li key={p.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-0.5 px-4 py-3 text-sm sm:px-5">
          <span className="break-words">{p.payee}</span>
          <span className="text-right tabular-nums">{formatMoney(p.amountMinor)}</span>
          <span className="text-xs text-muted">
            {formatDate(p.date)} · {p.account}
          </span>
        </li>
      ))}
    </Folded>
  );
}

/** What your subscriptions cost a month, what is due soon, and your other regular bills. */
export async function SubscriptionsPage() {
  const { summary: s, noPattern, found } = await loadSubscriptions();

  return (
    <>
      <PageHeader title="Subscriptions" description="Payments that repeat, found in your transactions. Loans, transfers and card repayments are left out." />

      {found === 0 && noPattern.length === 0 ? (
        <EmptyState>
          Nothing repeats yet. A monthly payment shows here after its third one, or its second when it is filed under Subscriptions in{" "}
          <Link href="/transactions" className="text-accent hover:underline">
            Transactions
          </Link>
          .
        </EmptyState>
      ) : (
        <div className="space-y-4">
          <Card className="sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-x-12 gap-y-6">
              <LeadFigure label="Subscriptions a month" minor={s.subscriptionsMonthlyMinor}>
                <p className="mt-2 text-sm text-muted">{formatMoney(s.subscriptionsYearlyMinor)} a year at today&rsquo;s prices</p>
              </LeadFigure>
              <SideFigures>
                <SideFigure label="Regular bills a month" value={formatMoney(s.billsMonthlyMinor)} />
                <SideFigure label="Due in 30 days" value={formatMoney(s.upcomingMinor)} />
              </SideFigures>
            </div>
          </Card>

          {s.unsure.length > 0 && (
            <div className={`overflow-hidden ${cardClass}`}>
              <LedgerSection id="unsure" title="Worth checking" note="not counted until you pick" totalLabel="" total="">
                {rows(s.unsure)}
              </LedgerSection>
            </div>
          )}

          {s.upcoming.length > 0 && <Upcoming payments={s.upcoming} totalMinor={s.upcomingMinor} />}

          {s.subscriptions.length + s.bills.length > 0 && (
            <div className={`overflow-hidden ${cardClass}`}>
              {s.subscriptions.length > 0 && (
                <LedgerSection id="subscriptions" title="Subscriptions" totalLabel="Total" total={`${formatMoney(s.subscriptionsMonthlyMinor)} a month`}>
                  {rows(s.subscriptions)}
                </LedgerSection>
              )}
              {s.bills.length > 0 && (
                <LedgerSection id="bills" title="Other regular bills" totalLabel="Total" total={`${formatMoney(s.billsMonthlyMinor)} a month`}>
                  {rows(s.bills)}
                </LedgerSection>
              )}
            </div>
          )}

          {s.stopped.length > 0 && <Folded title={`Stopped (${s.stopped.length})`}>{rows(s.stopped)}</Folded>}
          {noPattern.length > 0 && <NoPattern payments={noPattern} />}
          {s.dismissed.length > 0 && <Folded title={`Not recurring (${s.dismissed.length})`}>{rows(s.dismissed)}</Folded>}
        </div>
      )}
    </>
  );
}
