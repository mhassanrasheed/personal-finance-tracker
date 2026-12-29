import Link from "next/link";
import { Button, cardClass, Field, formatMoney, LedgerRow, LedgerSection, Money, Select } from "@/components/ui";
import { groupByDay, KIND_LABELS } from "@/domain/transactions";
import { type CountedRow, TRIP_SORTS, tripDayTotals, type TripPart, type TripRow, type TripSummary, type TripView, viewTripRows } from "@/domain/trips";
import { type CategoryChoice, ChangeCategory } from "@/features/review";
import { formatDay, formatWeekday, plural } from "./format";
import { RemovePaymentButton } from "./payment-buttons";

const ROWS_SHOWN = 100;

function TripTransactionRow({ row: r, categories, showDate = false }: { row: TripRow | CountedRow; categories: CategoryChoice[]; showDate?: boolean }) {
  const date = showDate && formatDay(r.localDate);
  const local = r.originalCurrency && r.originalAmountMinor !== null ? formatMoney(r.originalAmountMinor, r.originalCurrency) : null;
  const added = "added" in r && r.added;
  const share = r.shareMinor !== undefined && `Shared on Splitwise: your share, ${formatMoney(r.shareMinor, r.currency)}, is counted`;
  return (
    <LedgerRow
      title={r.description}
      detail={[date, KIND_LABELS[r.kind]].filter(Boolean).join(" · ")}
      amount={<Money minor={r.amountMinor} currency={r.currency} />}
      amountNote={local}
      category={<ChangeCategory transactionId={r.id} categoryId={r.categoryId ?? null} label={r.category ?? "Uncategorised"} categories={categories} />}
      side={r.account}
      phoneSide={[date, local ?? r.account].filter(Boolean).join(" · ")}
      shared={
        (added || share) && (
          <>
            {[added && "Added by you", share].filter(Boolean).join(" · ")}
            {added && (
              <>
                {" · "}
                <RemovePaymentButton transactionId={r.id} name={r.description} />
              </>
            )}
          </>
        )
      }
    />
  );
}

/** The trip's counted transactions: what you added, then by day, or one plain list when sorted another way. */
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
  const byDay = view.sort === "date";
  const added = byDay ? rows.filter((r) => r.added) : [];
  const rest = byDay ? rows.filter((r) => !r.added) : rows;
  const shown = rest.slice(0, ROWS_SHOWN);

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
      {byDay ? (
        <div className={`overflow-hidden ${cardClass}`}>
          {added.length > 0 && (
            <LedgerSection id="added" title="Added by you" totalLabel="Total added" total={formatMoney(added.reduce((n, r) => n + r.amountMinor, 0))}>
              {added.map((r) => (
                <TripTransactionRow key={r.id} row={r} categories={categories} showDate />
              ))}
            </LedgerSection>
          )}
          {groupByDay(shown, tripDayTotals(rest)).map((d) => (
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
      {rest.length > shown.length && (
        <p className="mt-2 text-xs text-muted">
          Showing {shown.length} of {rest.length}
        </p>
      )}
    </section>
  );
}

/** Payments left out of the trip's total, listed so you can check them. */
export function TripLeftOut({ id, title, description, part, categories }: { id: string; title: string; description: string; part: TripPart; categories: CategoryChoice[] }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-20 md:scroll-mt-4">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id={`${id}-title`} className="text-base font-medium">
          {title}
        </h2>
        <p className="text-sm text-muted tabular-nums">{formatMoney(part.spentMinor)}</p>
      </div>
      <p className="mb-3 text-sm text-muted">{description}</p>
      <ul className={`divide-y divide-line ${cardClass}`}>
        {part.rows.map((r) => (
          <TripTransactionRow key={r.id} row={r} categories={categories} showDate />
        ))}
      </ul>
    </section>
  );
}
