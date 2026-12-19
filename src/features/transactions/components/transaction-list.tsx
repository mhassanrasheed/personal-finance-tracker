import { cardClass, formatMoney, Money } from "@/components/ui";
import { type CategoryFilterOption, type DayTotal, groupByDay, KIND_LABELS, type TransactionListItem } from "@/domain/transactions";
import { ChangeCategory } from "@/features/review";

const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { ...o, day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const dayFormat = fmt({ weekday: "short" });
const dateFormat = fmt({});
const at = (d: string) => new Date(`${d}T00:00:00Z`);

/**
 * One transaction. On phones two lines: what and how much, then category and account.
 * Wider, the same cells sit in four columns that line up down the page.
 */
function TransactionRow({ t, categories, showDate }: { t: TransactionListItem; categories: CategoryFilterOption[]; showDate: boolean }) {
  const otherSide = t.linkedAccountName ? `${t.amountMinor < 0 ? "to" : "from"} ${t.linkedAccountName}` : "";
  const abroad = t.originalAmountMinor !== null && t.originalCurrency ? formatMoney(t.originalAmountMinor, t.originalCurrency) : null;
  const category = t.categoryName ?? t.providerCategory ?? "Uncategorised";

  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-1 px-4 py-3 text-sm sm:px-5 md:grid-cols-[minmax(0,1fr)_13rem_8rem_7rem]">
      <div className="min-w-0">
        <p className="truncate font-medium md:overflow-visible md:break-words md:whitespace-normal">{t.description}</p>
        <p className="mt-0.5 hidden text-xs text-muted md:block">
          {[showDate && dateFormat.format(at(t.localDate)), `${KIND_LABELS[t.kind]} ${otherSide}`.trim(), t.counterparty !== t.description && t.counterparty].filter(Boolean).join(" · ")}
        </p>
      </div>
      <div className="text-right whitespace-nowrap md:order-last">
        <Money minor={t.amountMinor} currency={t.currency} />
        {abroad && <p className="hidden text-xs text-muted tabular-nums md:block">{abroad}</p>}
      </div>
      {/* Open on a phone, the form takes the whole width. */}
      <div className="min-w-0 has-[[open]]:col-span-full md:has-[[open]]:col-span-1">
        <ChangeCategory
          transactionId={t.id}
          categoryId={t.categoryId}
          label={
            t.needsReview ? (
              <>
                <span className="text-warning">To review</span> · {category}
              </>
            ) : (
              category
            )
          }
          categories={categories}
        />
      </div>
      <p className="col-start-2 max-w-36 truncate text-right text-xs text-muted md:col-start-auto md:max-w-none md:text-left md:text-sm">
        <span className="md:hidden">{[showDate && dateFormat.format(at(t.localDate)), abroad, `${t.accountName} ${otherSide}`.trim()].filter(Boolean).join(" · ")}</span>
        <span className="hidden md:inline">{t.accountName}</span>
      </p>
    </li>
  );
}

/** Transactions under a heading for each day, like a bank passbook. Sorted any other way, one plain list with dates. */
export function TransactionList({ items, days, categories }: { items: TransactionListItem[]; days: DayTotal[]; categories: CategoryFilterOption[] }) {
  if (days.length === 0) {
    return (
      <ul className={`divide-y divide-line ${cardClass}`}>
        {items.map((t) => (
          <TransactionRow key={t.id} t={t} categories={categories} showDate />
        ))}
      </ul>
    );
  }
  return (
    <div className={`overflow-hidden ${cardClass}`}>
      {groupByDay(items, days).map((d) => (
        <section key={d.day} aria-labelledby={`day-${d.day}`} className="border-t border-line first:border-t-0">
          <div className="flex items-baseline justify-between gap-4 border-b border-line bg-raised px-4 py-2 text-xs sm:px-5">
            <h2 id={`day-${d.day}`} className="font-medium">
              {dayFormat.format(at(d.day))}
              {d.count > d.items.length && <span className="font-normal text-muted"> · {d.items.length} of {d.count} on this page</span>}
            </h2>
            <p className="shrink-0 text-secondary tabular-nums">
              <span className="sr-only">Day total </span>
              {formatMoney(d.totalMinor)}
            </p>
          </div>
          <ul className="divide-y divide-line">
            {d.items.map((t) => (
              <TransactionRow key={t.id} t={t} categories={categories} showDate={false} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
