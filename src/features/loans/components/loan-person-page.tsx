import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Card, formatMoney, LeadFigure, Notice, PageHeader, SideFigure, SideFigures } from "@/components/ui";
import { todayUk } from "@/domain/importing";
import { canSeparate } from "@/domain/loans";
import { loadLoanPerson } from "../server/queries";
import { formatDate, standing } from "./format";
import { LoanEntryForm } from "./loan-entry-form";
import { PersonLedger } from "./person-ledger";
import { PersonNames } from "./person-names";

/** One person: where you stand with them, every entry with the running balance, and their names. */
export async function LoanPersonPage({ id }: { id: string }) {
  const loaded = await loadLoanPerson(id);
  // Their last entry was deleted or moved to someone else.
  if (!loaded) redirect("/loans");
  const { person: p, others: everyoneElse } = loaded;
  // The name was saved or merged since: go to the person's address.
  if (p.id !== id) redirect(`/loans/${p.id}`);
  const today = todayUk();
  // Lead with what is outstanding, pounds first.
  const b = p.balances.find((x) => x.balanceMinor !== 0) ?? p.balances[0]!;
  const others = p.balances.filter((x) => x !== b && x.balanceMinor !== 0);

  return (
    <>
      <Link href="/loans" className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-ink hover:underline">
        <ArrowLeft className="size-4" aria-hidden /> All loans
      </Link>
      <PageHeader title={p.name} description={`Last entry ${formatDate(p.lastDate)}`} />

      <Card className="sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-x-12 gap-y-6">
          <LeadFigure label={b.balanceMinor > 0 ? "They owe you" : b.balanceMinor < 0 ? "You owe them" : "Settled"} minor={Math.abs(b.balanceMinor)} currency={b.currency}>
            {others.map((o) => (
              <p key={o.currency} className="mt-2 text-sm text-muted">
                In {o.currency}, {standing(o.balanceMinor, o.currency)}
              </p>
            ))}
            {/* Only worth saying when something other than Splitwise changes the balance. */}
            {p.balances
              .filter((x) => x.splitwiseMinor !== null && x.splitwiseMinor !== x.balanceMinor)
              .map((x) => (
                <p key={x.currency} className="mt-2 text-sm text-muted">
                  On Splitwise alone, {standing(x.splitwiseMinor!, x.currency)}
                </p>
              ))}
          </LeadFigure>
          <SideFigures>
            {(b.lentMinor > 0 || b.paidBackMinor > 0) && (
              <>
                <SideFigure label="You lent" value={formatMoney(b.lentMinor, b.currency)} />
                <SideFigure label="They paid back" value={formatMoney(b.paidBackMinor, b.currency)} />
              </>
            )}
            {(b.borrowedMinor > 0 || b.repaidMinor > 0) && (
              <>
                <SideFigure label="You borrowed" value={formatMoney(b.borrowedMinor, b.currency)} />
                <SideFigure label="You paid back" value={formatMoney(b.repaidMinor, b.currency)} />
              </>
            )}
          </SideFigures>
        </div>
      </Card>
      {p.balances.some((x) => x.overpaid) && (
        <Notice tone="warning" className="mt-4">
          They paid back more than is recorded as lent. If you lent it in cash or before these records start, add that below.
        </Notice>
      )}

      <div className="mt-10 space-y-10">
        <PersonLedger person={p} today={today} />
        <Card>
          <h2 className="mb-4 text-sm font-medium">Add an entry by hand</h2>
          <LoanEntryForm person={p.name} today={today} />
        </Card>
        <PersonNames id={p.id} name={p.name} names={p.names.map((n) => ({ ...n, separable: canSeparate(p, n.key) }))} others={everyoneElse} />
      </div>
    </>
  );
}
