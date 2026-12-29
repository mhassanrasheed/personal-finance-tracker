import Link from "next/link";
import { cardClass, formatMoney, LedgerSection } from "@/components/ui";
import { groupHistory, missingRupees, type PeriodTotal, RECENT_TRANSFERS, type Remittance, type RemittanceView, remittanceHref } from "@/domain/remittances";
import { transfers } from "./format";
import { TransferRow } from "./transfer-row";

/** Every transfer under its year, newest first: the latest few until you ask for all of them. */
export function TransferHistory({ list, byYear, view }: { list: Remittance[]; byYear: PeriodTotal[]; view: RemittanceView }) {
  const limit = view.all ? list.length : RECENT_TRANSFERS;
  const missing = missingRupees(list).length;
  return (
    <section aria-labelledby="history">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="history" className="text-base font-medium">
          History
        </h2>
        <p className="text-sm text-muted">{list.length > limit ? `Latest ${limit} of ${transfers(list.length)}` : transfers(list.length)}</p>
      </div>
      {missing > 0 && (
        <p className="mb-3 text-sm text-muted">
          {missing === 1 ? "1 transfer has" : `${missing} transfers have`} no rupees entered.{" "}
          <Link href="/remittances/rupees" className="text-accent hover:underline">
            {missing === 1 ? "Enter them" : "Enter them all at once"}
          </Link>
        </p>
      )}
      <div className={`overflow-hidden ${cardClass}`}>
        {groupHistory(list, byYear, limit).map(({ total, items }) => (
          <LedgerSection
            key={total.key}
            id={`sent-${total.key}`}
            title={total.key}
            note={[total.count > items.length && `${items.length} of ${total.count} shown`, total.refundedMinor > 0 && `${formatMoney(total.refundedMinor)} came back`].filter(Boolean).join(" · ") || undefined}
            totalLabel="Year total"
            total={formatMoney(total.paidMinor)}
          >
            {items.map((r) => (
              <TransferRow key={r.id} transfer={r} />
            ))}
          </LedgerSection>
        ))}
      </div>
      {list.length > RECENT_TRANSFERS && (
        <Link href={remittanceHref({ ...view, all: !view.all })} scroll={false} className="mt-3 inline-block text-sm text-accent hover:underline">
          {view.all ? "Show only the latest" : `Show all ${transfers(list.length)}`}
        </Link>
      )}
    </section>
  );
}
