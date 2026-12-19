import Link from "next/link";
import { formatMoney } from "@/components/ui";
import type { RecurringItem } from "@/domain/recurring";
import { CADENCE_LABELS, formatDate, formatPrice, priceNote, whenNext } from "./format";
import { type KindChoice, KindForm, RenameForm } from "./item-forms";

const SUBSCRIPTION: KindChoice = { value: "subscription", label: "Subscription" };
const BILL: KindChoice = { value: "bill", label: "Regular bill" };
const DISMISS: KindChoice = { value: "dismissed", label: "Not recurring" };
const RESTORE: KindChoice = { value: "auto", label: "Put back" };

function choicesFor(i: RecurringItem): KindChoice[] {
  if (i.kind === "dismissed") return [RESTORE];
  if (i.kind === "subscription") return [{ ...BILL, label: "Move to regular bills" }, DISMISS];
  if (i.kind === "bill") return [{ ...SUBSCRIPTION, label: "Move to subscriptions" }, DISMISS];
  return [SUBSCRIPTION, BILL, DISMISS];
}

const SHOWN = 6;

/** The payments behind an item, and the ways to correct it. */
function Details({ item: i }: { item: RecurringItem }) {
  return (
    <details className="col-span-full">
      <summary className="w-fit cursor-pointer list-none py-1 text-xs text-accent hover:underline [&::-webkit-details-marker]:hidden">
        {i.payments.length} payments<span className="sr-only"> to {i.name}</span> · Edit
      </summary>
      <div className="mt-2 mb-1 grid gap-5 md:grid-cols-2 md:gap-8">
        <div>
          <ul className="divide-y divide-line border-y border-line">
            {i.payments.slice(0, SHOWN).map((p) => (
              <li key={p.id} className="flex justify-between gap-4 py-1.5 tabular-nums">
                <span className="text-secondary">{formatDate(p.date)}</span>
                <span>{formatMoney(p.amountMinor)}</span>
              </li>
            ))}
          </ul>
          <Link href={`/transactions?${new URLSearchParams({ q: i.search, direction: "out" })}`} className="mt-2 inline-block text-xs text-accent hover:underline">
            See them in Transactions
          </Link>
        </div>
        <div className="space-y-4">
          <RenameForm id={i.id} name={i.name} payee={i.payee} />
          {i.kind !== "unsure" && <KindForm id={i.id} name={i.name} choices={choicesFor(i)} />}
        </div>
      </div>
    </details>
  );
}

/** One recurring payment: what it costs, how often, when it is next due, and what changed. Goes inside a list. */
export function RecurringRow({ item: i }: { item: RecurringItem }) {
  const note = priceNote(i);
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-0.5 px-4 py-3 text-sm sm:px-5">
      <p className="font-medium break-words">{i.name}</p>
      <p className="text-right font-medium tabular-nums">
        {i.varies && <span className="font-normal text-muted">About </span>}
        {formatMoney(i.amountMinor)}
      </p>
      <p className="text-xs text-muted">
        {CADENCE_LABELS[i.cadence]} · {i.account}
      </p>
      <p className={`text-right text-xs ${i.status === "late" ? "text-warning" : "text-muted"}`}>{whenNext(i)}</p>
      {(note || i.foreignPrice || i.cadence !== "monthly") && (
        <p className="col-span-full text-xs text-muted tabular-nums">
          {[i.cadence !== "monthly" && `${formatMoney(i.monthlyMinor)} a month`, i.foreignPrice && `Charged as ${formatPrice(i.foreignPrice)}`, note].filter(Boolean).join(" · ")}
        </p>
      )}
      {i.kind === "unsure" && (
        <div className="col-span-full mt-2">
          <KindForm id={i.id} name={i.name} choices={choicesFor(i)} />
        </div>
      )}
      <Details item={i} />
    </li>
  );
}
