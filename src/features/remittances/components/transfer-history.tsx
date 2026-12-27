import Link from "next/link";
import { cardClass, formatMoney, LedgerSection } from "@/components/ui";
import { effectiveRateOf, groupHistory, type PeriodTotal, RECENT_TRANSFERS, type Remittance, type RemittanceView, remittanceHref, totalPaidMinor } from "@/domain/remittances";
import { ChangePurpose } from "./change-purpose";
import { DeleteRemittanceButton } from "./delete-remittance-button";
import { formatDate, formatRupees, transfers } from "./format";

/** One transfer: who and how much, then what for and the rupees, then the small print. */
function TransferRow({ transfer: r }: { transfer: Remittance }) {
  const effective = effectiveRateOf(r);
  const rate = effective !== null && `rate ${effective.toFixed(2)}`;
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-1 px-4 py-3 text-sm sm:px-5 md:grid-cols-[minmax(0,1fr)_13rem_10rem_7rem]">
      <div className="min-w-0">
        <p className="truncate font-medium">
          {r.recipientName ?? "No name"}
          {r.refunded && <span className="font-normal text-muted"> · came back</span>}
        </p>
        <p className="mt-0.5 text-xs text-muted">
          {formatDate(r.sentOn)} · {r.fundingAccount ? `from ${r.fundingAccount}` : "no bank payment linked"}
          {rate && <span className="md:hidden"> · {rate}</span>}
        </p>
      </div>
      <div className="text-right whitespace-nowrap tabular-nums md:order-last">
        <p>{formatMoney(totalPaidMinor(r))}</p>
        <p className="mt-0.5 text-xs text-muted">{r.receiveAmountMinor !== null ? formatRupees(r.receiveAmountMinor) : "No rupees entered"}</p>
      </div>
      {/* Open on a phone, the form takes the whole width. */}
      <div className="min-w-0 has-[[open]]:col-span-full md:has-[[open]]:col-span-1">
        <ChangePurpose remittanceId={r.id} purpose={r.purpose} recipient={r.recipientName} />
      </div>
      <div className="col-start-2 flex items-baseline justify-end gap-3 text-xs text-muted md:col-start-auto md:block">
        <p className="tabular-nums">
          Fee {formatMoney(r.feeMinor)}
          {rate && <span className="hidden md:inline"> · {rate}</span>}
        </p>
        <DeleteRemittanceButton id={r.id} />
      </div>
    </li>
  );
}

/** Every transfer under its year, newest first: the latest few until you ask for all of them. */
export function TransferHistory({ list, byYear, view }: { list: Remittance[]; byYear: PeriodTotal[]; view: RemittanceView }) {
  const limit = view.all ? list.length : RECENT_TRANSFERS;
  return (
    <section aria-labelledby="history">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="history" className="text-base font-medium">
          History
        </h2>
        <p className="text-sm text-muted">{list.length > limit ? `Latest ${limit} of ${transfers(list.length)}` : transfers(list.length)}</p>
      </div>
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
