import Link from "next/link";
import { Card, cardClass, EmptyState, formatMoney, LeadFigure, LedgerSection, Notice, PageHeader, SideFigure, SideFigures } from "@/components/ui";
import { todayUk } from "@/domain/importing";
import type { CurrencySummary, LoanPerson } from "@/domain/loans";
import { loadLoans } from "../server/queries";
import { people as count } from "./format";
import { LoanEntryForm } from "./loan-entry-form";
import { PersonRows } from "./person-list";
import { SplitwiseForm } from "./splitwise-form";

/** Who owes whom in one currency. `named` adds the currency to the headings, for all but pounds. */
function CurrencySections({ summary: s, named }: { summary: CurrencySummary; named: boolean }) {
  const note = named && s.currency;
  return (
    <>
      {s.owedToYou.people.length > 0 && (
        <LedgerSection id={`owed-to-you-${s.currency}`} title="They owe you" note={note} totalLabel="Total" total={formatMoney(s.owedToYou.minor, s.currency)}>
          <PersonRows lines={s.owedToYou.people} />
        </LedgerSection>
      )}
      {s.youOwe.people.length > 0 && (
        <LedgerSection id={`you-owe-${s.currency}`} title="You owe them" note={note} totalLabel="Total" total={formatMoney(s.youOwe.minor, s.currency)}>
          <PersonRows lines={s.youOwe.people} />
        </LedgerSection>
      )}
    </>
  );
}

function OverpaidNotice({ people }: { people: LoanPerson[] }) {
  if (people.length === 0) return null;
  return (
    <Notice tone="warning" className="mt-4">
      {people.map((p, i) => (
        <span key={p.id}>
          {i > 0 && (i === people.length - 1 ? " and " : ", ")}
          <Link href={`/loans/${p.id}`} className="font-medium underline">
            {p.name}
          </Link>
        </span>
      ))}{" "}
      paid back more than is recorded as lent, so the difference shows as money you owe. If you lent it in cash or before these records start, add that by hand.
    </Notice>
  );
}

/** Loans: what you are owed less what you owe, then each person, with settled ones folded away. */
export async function LoansPage() {
  const { people, summary: s } = await loadLoans();

  return (
    <>
      <PageHeader title="Loans" description="Who owes you, and whom you owe. Loans never count as spending." />

      {people.length === 0 ? (
        <EmptyState>No loans yet. File a payment under Loans in Transactions, mark a transfer home as a loan, or add loans below.</EmptyState>
      ) : (
        <>
          <Card className="sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-x-12 gap-y-6">
              <LeadFigure label={s.home.netMinor < 0 ? "You owe overall" : "Owed to you overall"} minor={Math.abs(s.home.netMinor)}>
                {s.others.length > 0 && (
                  <p className="mt-2 text-sm text-muted">
                    Not counting{" "}
                    {s.others
                      .flatMap((o) => [
                        o.owedToYou.minor > 0 && `${formatMoney(o.owedToYou.minor, o.currency)} owed to you`,
                        o.youOwe.minor > 0 && `${formatMoney(o.youOwe.minor, o.currency)} you owe`,
                      ])
                      .filter(Boolean)
                      .join(", ")}
                  </p>
                )}
              </LeadFigure>
              <SideFigures>
                <SideFigure label="Owed to you" value={formatMoney(s.home.owedToYou.minor)}>
                  <span className="mt-1 block text-sm text-muted">by {count(s.home.owedToYou.people.length)}</span>
                </SideFigure>
                <SideFigure label="You owe" value={formatMoney(s.home.youOwe.minor)}>
                  <span className="mt-1 block text-sm text-muted">to {count(s.home.youOwe.people.length)}</span>
                </SideFigure>
              </SideFigures>
            </div>
          </Card>

          <OverpaidNotice people={people.filter((p) => p.balances.some((b) => b.overpaid))} />

          <div className={`mt-4 overflow-hidden ${cardClass}`}>
            <CurrencySections summary={s.home} named={false} />
            {s.others.map((o) => (
              <CurrencySections key={o.currency} summary={o} named />
            ))}
            {s.settled.length > 0 && (
              <details className="border-t border-line first:border-t-0">
                <summary className="cursor-pointer px-4 py-3 text-sm text-secondary hover:text-ink sm:px-5">Settled with {count(s.settled.length)}</summary>
                <ul className="divide-y divide-line border-t border-line">
                  <PersonRows lines={s.settled.map((person) => ({ person, balance: person.balances[0]! }))} />
                </ul>
              </details>
            )}
          </div>
        </>
      )}

      <div className="mt-8 space-y-4">
        <details className={`p-4 sm:p-5 ${cardClass}`} open={people.length === 0}>
          <summary className="cursor-pointer text-sm font-medium">Add a loan by hand</summary>
          <p className="mt-2 mb-4 max-w-2xl text-sm text-muted">For cash, or anything your bank payments don&rsquo;t show.</p>
          <LoanEntryForm names={people.map((p) => p.name)} today={todayUk()} />
        </details>
        <details className={`p-4 sm:p-5 ${cardClass}`}>
          <summary className="cursor-pointer text-sm font-medium">Import from Splitwise</summary>
          <p className="mt-2 mb-4 max-w-2xl text-sm text-muted">
            Takes the JSON export of all your expenses, not the spreadsheet Splitwise offers for one group. Importing a newer export adds what is new, changes what you edited and removes
            what you deleted. Money that is also in your bank payments is counted once.
          </p>
          <SplitwiseForm />
          <p className="mt-3 text-sm text-muted">
            Bills split there count as spending only up to your share. See which payments paid them in{" "}
            <Link href="/shared-bills" className="text-accent hover:underline">
              Shared bills
            </Link>
            .
          </p>
        </details>
      </div>
    </>
  );
}
