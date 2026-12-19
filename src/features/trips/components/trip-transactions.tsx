import Link from "next/link";
import { Button, cardClass, Field, formatMoney, LedgerRow, LedgerSection, Money, Select } from "@/components/ui";
import { groupByDay, KIND_LABELS } from "@/domain/transactions";
import { TRIP_SORTS, tripDayTotals, type TripRow, type TripSummary, type TripView, viewTripRows } from "@/domain/trips";
import { type CategoryChoice, ChangeCategory } from "@/features/review";
import { formatDay, formatWeekday, plural } from "./format";

const ROWS_SHOWN = 100;

function TripTransactionRow({ row: r, categories, showDate = false }: { row: TripRow; categories: CategoryChoice[]; showDate?: boolean }) {
  const date = showDate && formatDay(r.localDate);
  const local = r.originalCurrency && r.originalAmountMinor !== null ? formatMoney(r.originalAmountMinor, r.originalCurrency) : null;
  return (
    <LedgerRow
      title={r.description}
      detail={[date, KIND_LABELS[r.kind]].filter(Boolean).join(" · ")}
      amount={<Money minor={r.amountMinor} currency={r.currency} />}
      amountNote={local}
      category={<ChangeCategory transactionId={r.id} categoryId={r.categoryId ?? null} label={r.category ?? "Uncategorised"} categories={categories} />}
      side={r.account}
      phoneSide={[date, local ?? r.account].filter(Boolean).join(" · ")}
    />
  );
}

/** The trip's counted transactions, by day, or as one plain list when sorted another way. */
export function TripTransactions({
  summary,
  view,
  categories,
  action,
  showAllHref,
}: {
  summary: TripSummary;
  view: TripView;
  categories: CategoryChoice[];
  /** Where the filter form goes. */
  action: string;
  showAllHref: string;
}) {
  const rows = viewTripRows(summary, view);
  const shown = rows.slice(0, ROWS_SHOWN);

  return (
    <section id="transactions" aria-labelledby="transactions-title" className="scroll-mt-20 md:scroll-mt-4">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
        <div>
          <h2 id="transactions-title" className="text-base font-medium">
            Transactions
          </h2>
          <p className="text-sm text-muted">
            {plural(rows.length, "transaction")}
            {view.category && (
              <>
                {" "}
                in {view.category} ·{" "}
                <Link href={showAllHref} className="text-accent hover:underline">
                  show all
                </Link>
              </>
            )}
          </p>
        </div>
        {/* Keyed, so the fields follow when a link above changes the view. */}
        <form key={`${view.category}-${view.sort}`} method="get" action={action} className="grid w-full grid-cols-2 items-end gap-3 sm:flex sm:w-auto">
          <Field label="Category">
            <Select name="category" defaultValue={view.category ?? ""} className="w-full sm:w-48">
              <option value="">All categories</option>
              {summary.byCategory.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Sort">
            <Select name="sort" defaultValue={view.sort} className="w-full sm:w-40">
              {Object.entries(TRIP_SORTS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          <Button type="submit" variant="secondary" className="col-span-2">
            Apply
          </Button>
        </form>
      </div>
      {view.sort === "date" ? (
        <div className={`overflow-hidden ${cardClass}`}>
          {groupByDay(shown, tripDayTotals(rows)).map((d) => (
            <LedgerSection
              key={d.day}
              id={`day-${d.day}`}
              title={formatWeekday(d.day)}
              note={d.count > d.items.length && `${d.items.length} of ${d.count} shown`}
              totalLabel="Day total"
              total={formatMoney(d.totalMinor)}
            >
              {d.items.map((r) => (
                <TripTransactionRow key={r.id} row={r} categories={categories} />
              ))}
            </LedgerSection>
          ))}
        </div>
      ) : (
        <ul className={`divide-y divide-line ${cardClass}`}>
          {shown.map((r) => (
            <TripTransactionRow key={r.id} row={r} categories={categories} showDate />
          ))}
        </ul>
      )}
      {rows.length > shown.length && (
        <p className="mt-2 text-xs text-muted">
          Showing {shown.length} of {rows.length}
        </p>
      )}
    </section>
  );
}

/** Subscriptions paid in the trip's dates. Listed so you can check them, never counted. */
export function TripSubscriptions({ subscriptions, categories }: { subscriptions: TripSummary["subscriptions"]; categories: CategoryChoice[] }) {
  return (
    <section id="subscriptions" aria-labelledby="subscriptions-title" className="scroll-mt-20 md:scroll-mt-4">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="subscriptions-title" className="text-base font-medium">
          Subscriptions, not counted
        </h2>
        <p className="text-sm text-muted tabular-nums">{formatMoney(subscriptions.spentMinor)}</p>
      </div>
      <p className="mb-3 text-sm text-muted">Paid during the trip but left out of its total. Change a category to count one.</p>
      <ul className={`divide-y divide-line ${cardClass}`}>
        {subscriptions.rows.map((r) => (
          <TripTransactionRow key={r.id} row={r} categories={categories} showDate />
        ))}
      </ul>
    </section>
  );
}
