import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Card, formatMoney, LeadFigure, Notice, PageHeader, SideFigure, SideFigures } from "@/components/ui";
import { todayUk } from "@/domain/importing";
import { canSeparate } from "@/domain/loans";
import { loadLoanPerson } from "../server/queries";
import { formatDate } from "./format";
import { LoanEntryForm } from "./loan-entry-form";
import { PersonLedger } from "./person-ledger";
import { PersonNames } from "./person-names";

/** One person: where you stand with them, every entry with the running balance, and their names. */
export async function LoanPersonPage({ id }: { id: string }) {
  const loaded = await loadLoanPerson(id);
  // Their last entry was deleted or moved to someone else.
  if (!loaded) redirect("/loans");
  const { person: p, others } = loaded;
  // The name was saved or merged since: go to the person's address.
  if (p.id !== id) redirect(`/loans/${p.id}`);
  const today = todayUk();

  return (
    <>
      <Link href="/loans" className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-ink hover:underline">
        <ArrowLeft className="size-4" aria-hidden /> All loans
      </Link>
      <PageHeader title={p.name} description={`Last entry ${formatDate(p.lastDate)}`} />

      <Card className="sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-x-12 gap-y-6">
          <LeadFigure label={p.balanceMinor > 0 ? "They owe you" : p.balanceMinor < 0 ? "You owe them" : "Settled"} minor={Math.abs(p.balanceMinor)} />
          <SideFigures>
            {(p.lentMinor > 0 || p.paidBackMinor > 0) && (
              <>
                <SideFigure label="You lent" value={formatMoney(p.lentMinor)} />
                <SideFigure label="They paid back" value={formatMoney(p.paidBackMinor)} />
              </>
            )}
            {(p.borrowedMinor > 0 || p.repaidMinor > 0) && (
              <>
                <SideFigure label="You borrowed" value={formatMoney(p.borrowedMinor)} />
                <SideFigure label="You paid back" value={formatMoney(p.repaidMinor)} />
              </>
            )}
          </SideFigures>
        </div>
      </Card>
      {p.overpaid && (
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
        <PersonNames id={p.id} name={p.name} names={p.names.map((n) => ({ ...n, separable: canSeparate(p, n.key) }))} others={others} />
      </div>
    </>
  );
}
