import Link from "next/link";
import { Card, cardClass, EmptyState, formatMoney, LeadFigure, LedgerSection, Notice, PageHeader, SideFigure, SideFigures } from "@/components/ui";
import { todayUk } from "@/domain/importing";
import { loadLoans } from "../server/queries";
import { people as count } from "./format";
import { LoanEntryForm } from "./loan-entry-form";
import { PersonRows } from "./person-list";

/** Loans: what you are owed less what you owe, then each person, with settled ones folded away. */
export async function LoansPage() {
  const { people, summary: s } = await loadLoans();
  const overpaid = people.filter((p) => p.overpaid);

  return (
    <>
      <PageHeader title="Loans" description="Who owes you, and whom you owe. Loans never count as spending." />

      {people.length === 0 ? (
        <EmptyState>No loans yet. File a payment under Loans in Transactions, mark a transfer home as a loan, or add one by hand below.</EmptyState>
      ) : (
        <>
          <Card className="sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-x-12 gap-y-6">
              <LeadFigure label={s.netMinor < 0 ? "You owe overall" : "Owed to you overall"} minor={Math.abs(s.netMinor)} />
              <SideFigures>
                <SideFigure label="Owed to you" value={formatMoney(s.owedToYou.minor)}>
                  <span className="mt-1 block text-sm text-muted">by {count(s.owedToYou.people.length)}</span>
                </SideFigure>
                <SideFigure label="You owe" value={formatMoney(s.youOwe.minor)}>
                  <span className="mt-1 block text-sm text-muted">to {count(s.youOwe.people.length)}</span>
                </SideFigure>
              </SideFigures>
            </div>
          </Card>

          {overpaid.length > 0 && (
            <Notice tone="warning" className="mt-4">
              {overpaid.map((p, i) => (
                <span key={p.id}>
                  {i > 0 && (i === overpaid.length - 1 ? " and " : ", ")}
                  <Link href={`/loans/${p.id}`} className="font-medium underline">
                    {p.name}
                  </Link>
                </span>
              ))}{" "}
              paid back more than is recorded as lent, so the difference shows as money you owe. If you lent it in cash or before these records start, add that by hand.
            </Notice>
          )}

          <div className={`mt-4 overflow-hidden ${cardClass}`}>
            {s.owedToYou.people.length > 0 && (
              <LedgerSection id="owed-to-you" title="They owe you" totalLabel="Total" total={formatMoney(s.owedToYou.minor)}>
                <PersonRows people={s.owedToYou.people} />
              </LedgerSection>
            )}
            {s.youOwe.people.length > 0 && (
              <LedgerSection id="you-owe" title="You owe them" totalLabel="Total" total={formatMoney(s.youOwe.minor)}>
                <PersonRows people={s.youOwe.people} />
              </LedgerSection>
            )}
            {s.settled.length > 0 && (
              <details className="border-t border-line first:border-t-0">
                <summary className="cursor-pointer px-4 py-3 text-sm text-secondary hover:text-ink sm:px-5">Settled with {count(s.settled.length)}</summary>
                <ul className="divide-y divide-line border-t border-line">
                  <PersonRows people={s.settled} />
                </ul>
              </details>
            )}
          </div>
        </>
      )}

      <details className={`mt-8 p-4 sm:p-5 ${cardClass}`} open={people.length === 0}>
        <summary className="cursor-pointer text-sm font-medium">Add a loan by hand</summary>
        <p className="mt-2 mb-4 max-w-2xl text-sm text-muted">For cash, or anything your bank payments don&rsquo;t show.</p>
        <LoanEntryForm names={people.map((p) => p.name)} today={todayUk()} />
      </details>
    </>
  );
}
