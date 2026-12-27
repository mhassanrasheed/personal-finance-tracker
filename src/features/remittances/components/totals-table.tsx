import { Card, formatMoney, ledgerTotalClass, SwitchLinks } from "@/components/ui";
import { type PeriodTotal, type RemittanceTotals, type RemittanceView, remittanceHref, TOTALS_BY, type TotalsBy } from "@/domain/remittances";
import { formatRupees, totalLabel } from "./format";

const MONTHS_SHOWN = 12;

const ROWS: Record<TotalsBy, (t: RemittanceTotals) => PeriodTotal[]> = {
  purpose: (t) => t.byPurpose,
  year: (t) => t.byYear,
  month: (t) => t.byMonth.slice(0, MONTHS_SHOWN),
};

const rupees = (t: PeriodTotal) => (t.receivedMinor > 0 ? formatRupees(t.receivedMinor) : "—");
const wide = "hidden pl-4 text-right tabular-nums md:table-cell";

/** On a phone, the fees, rupees and rate go under the name instead of in their own columns. */
function TotalsRow({ label, total: t, className }: { label: string; total: PeriodTotal; className: string }) {
  const details = [`Fees ${formatMoney(t.feeMinor)}`, t.receivedMinor > 0 && formatRupees(t.receivedMinor), t.effectiveRate !== null && `rate ${t.effectiveRate.toFixed(2)}`];
  return (
    <tr className={className}>
      <th scope="row" className="py-2 text-left [font-weight:inherit]">
        {label} <span className="font-normal text-muted tabular-nums md:hidden">· {t.count}</span>
        <span className="mt-0.5 block text-xs font-normal text-muted tabular-nums md:hidden">{details.filter(Boolean).join(" · ")}</span>
      </th>
      <td className={`${wide} py-2 text-muted`}>{t.count}</td>
      <td className="py-2 pl-4 text-right align-top tabular-nums">{formatMoney(t.paidMinor)}</td>
      <td className={`${wide} py-2`}>{formatMoney(t.feeMinor)}</td>
      <td className={`${wide} py-2`}>{rupees(t)}</td>
      <td className={`${wide} py-2`}>{t.effectiveRate?.toFixed(2) ?? "—"}</td>
    </tr>
  );
}

/** One table of totals, split by purpose, year or month. */
export function TotalsTable({ totals, view }: { totals: RemittanceTotals; view: RemittanceView }) {
  const { by } = view;
  const shortened = by === "month" && totals.byMonth.length > MONTHS_SHOWN;
  return (
    <Card className="sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <h2 className="text-sm font-medium">Totals{shortened && <span className="font-normal text-muted"> · latest {MONTHS_SHOWN} months</span>}</h2>
        <SwitchLinks
          label="Split totals by"
          scroll={false}
          options={(Object.keys(TOTALS_BY) as TotalsBy[]).map((k) => ({ href: remittanceHref({ ...view, by: k }), label: TOTALS_BY[k], current: k === by }))}
        />
      </div>
      <table className="w-full text-sm">
        <thead className="text-xs text-muted">
          <tr>
            <th className="pb-2 text-left font-medium">{TOTALS_BY[by]}</th>
            <th className={`${wide} pb-2 font-medium`}>Transfers</th>
            <th className="pb-2 pl-4 text-right font-medium">Sent</th>
            <th className={`${wide} pb-2 font-medium`}>Fees</th>
            <th className={`${wide} pb-2 font-medium`}>Received</th>
            <th className={`${wide} pb-2 font-medium`}>Rate after fees</th>
          </tr>
        </thead>
        <tbody className="font-normal">
          {ROWS[by](totals).map((t) => (
            <TotalsRow key={t.key} label={totalLabel(t.key)} total={t} className="border-t border-line" />
          ))}
          {totals.all && !shortened && <TotalsRow label="All transfers" total={totals.all} className={ledgerTotalClass} />}
        </tbody>
      </table>
      {totals.all && totals.all.refundedMinor > 0 && (
        <p className="mt-3 text-xs text-muted">{formatMoney(totals.all.refundedMinor)} came back from LemFi. It is taken off the month it arrived.</p>
      )}
    </Card>
  );
}
