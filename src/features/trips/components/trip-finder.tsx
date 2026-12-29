import { Button, cardClass, Field, Input, Money } from "@/components/ui";
import type { Candidates, TripView } from "@/domain/trips";
import { formatDay, plural } from "./format";
import { AddPaymentButton } from "./payment-buttons";

/** Finds payments made at home, such as flights, and adds them to the trip. Suggests travel ones until you search. */
export function TripFinder({ tripId, candidates: { rows, total }, view, action }: { tripId: string; candidates: Candidates; view: TripView; action: string }) {
  return (
    <section id="add" aria-labelledby="add-title" className="scroll-mt-20 md:scroll-mt-4">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
        <div className="max-w-prose">
          <h2 id="add-title" className="text-base font-medium">
            Add flights and other costs from home
          </h2>
          <p className="text-sm text-muted">From a year before the trip to three months after. Your Overview doesn&rsquo;t change.</p>
        </div>
        <form key={view.find} method="get" action={action} className="flex w-full items-end gap-3 sm:w-auto">
          {/* The list below keeps its category and order. */}
          {view.category && <input type="hidden" name="category" value={view.category} />}
          {view.sort !== "date" && <input type="hidden" name="sort" value={view.sort} />}
          <Field label="Find a payment" className="min-w-0 flex-1">
            <Input name="find" type="search" maxLength={100} defaultValue={view.find} placeholder="Name, category or amount" className="w-full sm:w-64" />
          </Field>
          <Button type="submit" variant="secondary">
            Search
          </Button>
        </form>
      </div>
      {rows.length === 0 ? (
        <p className={`px-4 py-3 text-sm text-muted sm:px-5 ${cardClass}`}>
          {view.find
            ? `No spending matches “${view.find}” around this trip, or it’s already in one.`
            : "Nothing else filed under Travel around this trip. Search to find a payment."}
        </p>
      ) : (
        <>
          <p className="mb-2 text-sm text-muted">
            {view.find ? `${plural(total, "payment")} found` : "Filed under Travel"}
            {total > rows.length && `, nearest ${rows.length} to the trip shown`}
          </p>
          <ul className={`divide-y divide-line ${cardClass}`}>
            {rows.map((r) => (
              <li key={r.id} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-4 px-4 py-3 text-sm sm:px-5">
                <div className="min-w-0">
                  <p className="truncate font-medium">{r.description}</p>
                  <p className="mt-0.5 text-xs text-muted">{[formatDay(r.localDate), r.category ?? "Uncategorised", r.account].join(" · ")}</p>
                </div>
                <Money minor={r.amountMinor} currency={r.currency} />
                <AddPaymentButton tripId={tripId} transactionId={r.id} name={r.description} />
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
