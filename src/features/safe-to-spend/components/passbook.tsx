import { cardClass, formatMoney, ledgerTotalClass } from "@/components/ui";
import type { SafeToSpendPageData } from "@/domain/safe-to-spend";
import { dayShort, dueNote } from "./labels";

/** Every payment due before payday in order, with what is left after each, like a page of a passbook. */
export function Passbook({ data: d, lastLabel }: { data: SafeToSpendPageData; lastLabel: string }) {
  const cell = "py-2.5 align-baseline";
  return (
    <section aria-labelledby="passbook" className={`${cardClass} px-4 pt-4 pb-5 sm:px-6 sm:pt-6`}>
      <h2 id="passbook" className="pb-3 text-sm font-medium">
        What is due before then
      </h2>
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-muted">
          <tr className="border-t border-line">
            <th className="w-14 py-2 font-medium sm:w-20">Date</th>
            <th className="py-2 font-medium">Payment</th>
            <th className="py-2 pl-4 text-right font-medium">Amount</th>
            <th className="hidden w-32 py-2 pl-4 text-right font-medium sm:table-cell">Left after</th>
          </tr>
        </thead>
        <tbody className="tabular-nums">
          <tr className="border-t border-line">
            <td className={`${cell} text-muted`}>{dayShort(d.today)}</td>
            <td className={cell}>In your current accounts</td>
            <td className={`${cell} pl-4 text-right sm:text-muted`}>
              <span className="sm:hidden">{formatMoney(d.heldMinor)}</span>
            </td>
            <td className={`${cell} hidden pl-4 text-right sm:table-cell`}>{formatMoney(d.heldMinor)}</td>
          </tr>
          {d.dues.map((p) => (
            <tr key={p.key} className="border-t border-line">
              <td className={`${cell} text-muted`}>{p.date ? dayShort(p.date) : "Now"}</td>
              <td className={`${cell} min-w-0`}>
                <span className="break-words">{p.name}</span>
                <span className="mt-0.5 block text-xs text-muted">{dueNote(p)}</span>
              </td>
              <td className={`${cell} pl-4 text-right whitespace-nowrap`}>
                {p.about && <span className="text-muted">About </span>}
                {formatMoney(p.amountMinor)}
                <span className="mt-0.5 block text-xs text-muted sm:hidden">{formatMoney(p.leftMinor)} left</span>
              </td>
              <td className={`${cell} hidden pl-4 text-right whitespace-nowrap sm:table-cell ${p.leftMinor < 0 ? "text-negative" : "text-secondary"}`}>{formatMoney(p.leftMinor)}</td>
            </tr>
          ))}
          {d.dues.length === 0 && (
            <tr className="border-t border-line">
              <td />
              <td colSpan={3} className={`${cell} text-muted`}>
                Nothing found that is due before then.
              </td>
            </tr>
          )}
        </tbody>
        <tfoot>
          <tr className={ledgerTotalClass}>
            <th scope="row" colSpan={2} className="py-2 text-left font-medium">
              {lastLabel}
            </th>
            <td colSpan={2} className="py-2 pl-4 text-right whitespace-nowrap tabular-nums">
              {formatMoney(d.leftMinor)}
            </td>
          </tr>
        </tfoot>
      </table>
    </section>
  );
}
