import { cardClass, formatMoney, LedgerSection, Money } from "@/components/ui";
import { balanceChange, groupByYear, type LedgerEntry, type LoanPerson } from "@/domain/loans";
import { DeleteEntryButton } from "./delete-entry-button";
import { formatDate, sourceOf, whatHappened } from "./format";
import { LoanEntryForm } from "./loan-entry-form";
import { TransferTypeForm } from "./transfer-type-form";

/** The way to correct an entry: by hand ones fully, transfers home only for what they were. */
function EntryEditor({ entry: e, person, today }: { entry: LedgerEntry; person: string; today: string }) {
  if (e.source === "bank" || e.source === "splitwise") return null;
  return (
    <details className="group col-span-full text-sm">
      <summary className="w-fit cursor-pointer list-none py-1 text-xs text-accent hover:underline [&::-webkit-details-marker]:hidden">
        {e.source === "manual" ? "Edit" : "Change"}
        <span className="sr-only"> the entry of {formatDate(e.date)}</span>
      </summary>
      <div className="mt-2 mb-1 space-y-3">
        {e.source === "manual" ? (
          <>
            <LoanEntryForm person={person} entry={{ id: e.id, date: e.date, type: e.type, amount: (e.amountMinor / 100).toFixed(2), note: e.note ?? "" }} today={today} />
            <DeleteEntryButton id={e.id} />
          </>
        ) : (
          <TransferTypeForm id={e.id} type={e.type} />
        )}
      </div>
    </details>
  );
}

function EntryRow({ entry: e, person, today }: { entry: LedgerEntry; person: string; today: string }) {
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-0.5 px-4 py-3 text-sm sm:px-5 md:grid-cols-[7rem_minmax(0,1fr)_8rem_9rem]">
      <p className="order-3 text-xs text-muted md:order-1 md:text-sm">
        {formatDate(e.date)}
        <span className="md:hidden"> · {sourceOf(e)}</span>
      </p>
      <div className="order-1 min-w-0 md:order-2">
        <p className="font-medium">{whatHappened(e)}</p>
        <p className="mt-0.5 hidden text-xs text-muted md:block">{sourceOf(e)}</p>
        {e.note && <p className="mt-0.5 text-xs break-words text-muted">{e.note}</p>}
        {e.sent && <p className="mt-0.5 text-xs text-muted">You sent {formatMoney(e.sent.amountMinor, e.sent.currency)}</p>}
        {e.splitwise?.note && <p className="mt-0.5 text-xs break-words text-muted">On Splitwise: {e.splitwise.note}</p>}
      </div>
      <p className="order-2 text-right md:order-3">
        {/* The way the money went: out of your pocket is a minus. */}
        <Money minor={-balanceChange(e)} currency={e.currency} />
      </p>
      <p className="order-4 text-right text-xs text-muted tabular-nums md:text-sm md:text-ink">
        <span className="md:sr-only">Balance </span>
        {formatMoney(e.balanceMinor, e.currency)}
      </p>
      <div className="order-5 col-span-full empty:hidden md:col-start-2">
        <EntryEditor entry={e} person={person} today={today} />
      </div>
    </li>
  );
}

/** Everything between you and one person, newest first, with the balance after each entry. */
export function PersonLedger({ person, today }: { person: LoanPerson; today: string }) {
  return (
    <section aria-labelledby="ledger">
      <h2 id="ledger" className="text-base font-medium">
        Ledger
      </h2>
      <p className="mt-1 mb-3 max-w-2xl text-sm text-muted">
        The balance is what they owe you after each entry; a minus means you owe them. {person.balances.length > 1 && "Each currency has its own balance. "}To take a bank payment out, change its category in Transactions.
        {person.entries.some((e) => e.source === "splitwise") && " Splitwise entries are changed on Splitwise, then imported again."}
      </p>
      <div className={`overflow-hidden ${cardClass}`}>
        <div className="hidden grid-cols-[7rem_minmax(0,1fr)_8rem_9rem] gap-x-4 border-b border-line px-5 py-2 text-xs text-muted md:grid" aria-hidden>
          <span>Date</span>
          <span>What happened</span>
          <span className="text-right">Amount</span>
          <span className="text-right">Balance</span>
        </div>
        {groupByYear(person.entries).map((y) => (
          <LedgerSection key={y.year} id={`year-${y.year}`} title={y.year} totalLabel="" total={y.closing.length ? `Balance ${y.closing.map((c) => formatMoney(c.minor, c.currency)).join(", ")}` : "Settled"}>
            {y.entries.map((e) => (
              <EntryRow key={`${e.source}-${e.id}`} entry={e} person={person.name} today={today} />
            ))}
          </LedgerSection>
        ))}
      </div>
    </section>
  );
}
