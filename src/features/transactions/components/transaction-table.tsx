import { Money } from "@/components/ui";
import { type CategoryFilterOption, KIND_LABELS, type TransactionListItem } from "@/domain/transactions";
import { ChangeCategory } from "@/features/review";

const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const formatDate = (d: string) => dateFormat.format(new Date(`${d}T00:00:00Z`));

export function TransactionTable({ items, categories }: { items: TransactionListItem[]; categories: CategoryFilterOption[] }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-surface">
      <table className="w-full text-sm">
        <thead className="border-b border-line text-left text-xs text-muted">
          <tr>
            <th className="px-4 py-3 font-medium">Date</th>
            <th className="px-4 py-3 font-medium">Description</th>
            <th className="hidden px-4 py-3 font-medium md:table-cell">Category</th>
            <th className="hidden px-4 py-3 font-medium sm:table-cell">Account</th>
            <th className="px-4 py-3 text-right font-medium">Amount</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {items.map((t) => (
            <tr key={t.id} className="hover:bg-raised">
              <td className="px-4 py-3 whitespace-nowrap text-muted">{formatDate(t.localDate)}</td>
              <td className="px-4 py-3">
                <div className="font-medium text-ink">{t.description}</div>
                <div className="text-xs text-muted">
                  {KIND_LABELS[t.kind]}
                  {t.linkedAccountName ? ` ${t.amountMinor < 0 ? "to" : "from"} ${t.linkedAccountName}` : ""}
                  {t.counterparty && t.counterparty !== t.description ? ` · ${t.counterparty}` : ""}
                </div>
              </td>
              <td className="hidden px-4 py-3 md:table-cell">
                {t.needsReview && (
                  <span className="mb-1 inline-block rounded-full bg-warning-soft px-2 py-0.5 text-xs text-warning">
                    to review
                  </span>
                )}
                <ChangeCategory
                  transactionId={t.id}
                  categoryId={t.categoryId}
                  label={t.categoryName ?? t.providerCategory ?? "Uncategorised"}
                  categories={categories}
                />
              </td>
              <td className="hidden px-4 py-3 text-muted sm:table-cell">{t.accountName}</td>
              <td className="px-4 py-3 text-right whitespace-nowrap">
                <Money minor={t.amountMinor} currency={t.currency} />
                {t.originalAmountMinor !== null && t.originalCurrency && (
                  <div className="text-xs text-muted">
                    <Money minor={t.originalAmountMinor} currency={t.originalCurrency} className="!text-muted" />
                  </div>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
