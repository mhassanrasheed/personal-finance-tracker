import Link from "next/link";
import { cardClass, formatMoney, LedgerRow, LedgerSection, Money } from "@/components/ui";
import { type CategoryFilterOption, type DayTotal, groupByDay, KIND_LABELS, type TransactionListItem } from "@/domain/transactions";
import { ChangeCategory } from "@/features/review";
import { FiledBy } from "./filed-by";
import { NoteForm } from "./note-form";

const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { ...o, day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const dayFormat = fmt({ weekday: "short" });
const dateFormat = fmt({});
const at = (d: string) => new Date(`${d}T00:00:00Z`);

function TransactionRow({ t, categories, showDate }: { t: TransactionListItem; categories: CategoryFilterOption[]; showDate: boolean }) {
  const otherSide = t.linkedAccountName ? `${t.amountMinor < 0 ? "to" : "from"} ${t.linkedAccountName}` : "";
  const abroad = t.originalAmountMinor !== null && t.originalCurrency ? formatMoney(t.originalAmountMinor, t.originalCurrency) : null;
  const category = t.categoryName ?? t.providerCategory ?? "Uncategorised";
  const date = showDate && dateFormat.format(at(t.localDate));

  return (
    <LedgerRow
      title={t.description}
      detail={[date, `${KIND_LABELS[t.kind]} ${otherSide}`.trim(), t.counterparty !== t.description && t.counterparty].filter(Boolean).join(" · ")}
      amount={<Money minor={t.amountMinor} currency={t.currency} />}
      amountNote={abroad}
      shared={
        (t.shared || t.note) && (
          <>
            {t.note && <p className="break-words">Note: {t.note}</p>}
            {t.shared && (
              <Link href="/shared-bills" className="hover:underline">
                Shared on Splitwise: your share {formatMoney(t.shared.shareMinor, t.currency)} of {formatMoney(t.shared.billMinor, t.shared.billCurrency)}
              </Link>
            )}
          </>
        )
      }
      category={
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
          verb="edit"
        >
          <FiledBy filing={t.filedBy} />
          <NoteForm transactionId={t.id} name={t.description} note={t.note} />
        </ChangeCategory>
      }
      side={t.accountName}
      phoneSide={[date, abroad, `${t.accountName} ${otherSide}`.trim()].filter(Boolean).join(" · ")}
    />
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
        <LedgerSection
          key={d.day}
          id={`day-${d.day}`}
          title={dayFormat.format(at(d.day))}
          note={d.count > d.items.length && `${d.items.length} of ${d.count} on this page`}
          totalLabel="Day total"
          total={formatMoney(d.totalMinor)}
        >
          {d.items.map((t) => (
            <TransactionRow key={t.id} t={t} categories={categories} showDate={false} />
          ))}
        </LedgerSection>
      ))}
    </div>
  );
}
