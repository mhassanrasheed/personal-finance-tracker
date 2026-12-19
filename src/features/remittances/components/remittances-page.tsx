import { formatMoney, PageHeader } from "@/components/ui";
import { effectiveRateOf, isRemittancePurpose, type PeriodTotal, PURPOSE_LABELS, totalPaidMinor } from "@/domain/remittances";
import { loadRemittances } from "../server/queries";
import { ChangePurpose } from "./change-purpose";
import { DeleteRemittanceButton } from "./delete-remittance-button";
import { LemfiStatementForm } from "./lemfi-statement-form";
import { RemittanceForm } from "./remittance-form";

const MONTHS_SHOWN = 12;
const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const monthFormat = new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
const formatDate = (d: string) => dateFormat.format(new Date(`${d}T00:00:00Z`));
const periodLabel = (key: string) =>
  isRemittancePurpose(key) ? PURPOSE_LABELS[key] : key.length === 4 ? key : monthFormat.format(new Date(`${key}-01T00:00:00Z`));
const pkr = (minor: number) => `Rs ${Math.round(minor / 100).toLocaleString("en-GB")}`;
const card = "rounded-2xl border border-zinc-200 p-4 dark:border-zinc-800";

function Totals({ title, rows, first = "Period" }: { title: string; rows: PeriodTotal[]; first?: string }) {
  return (
    <section className={card}>
      <h2 className="mb-3 text-sm font-medium">{title}</h2>
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-zinc-500">
          <tr>
            <th className="pb-2 font-medium">{first}</th>
            <th className="pb-2 text-right font-medium">Sent</th>
            <th className="pb-2 text-right font-medium">Fees</th>
            <th className="pb-2 text-right font-medium">Received</th>
            <th className="pb-2 text-right font-medium">Rate after fees</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((t) => (
            <tr key={t.key} className="border-t border-zinc-100 dark:border-zinc-800">
              <td className="py-1.5">
                {periodLabel(t.key)} <span className="text-xs text-zinc-500">· {t.count}</span>
              </td>
              <td className="py-1.5 text-right tabular-nums">{formatMoney(t.paidMinor)}</td>
              <td className="py-1.5 text-right tabular-nums text-zinc-500">{formatMoney(t.feeMinor)}</td>
              <td className="py-1.5 text-right tabular-nums">{t.receivedMinor > 0 ? pkr(t.receivedMinor) : "—"}</td>
              <td className="py-1.5 text-right tabular-nums">{t.effectiveRate?.toFixed(2) ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export async function RemittancesPage() {
  const { list, waiting, byYear, byMonth, byPurpose } = await loadRemittances();
  return (
    <>
      <PageHeader
        title="Remittances"
        description="Money you send home through LemFi. Payments to LemFi never count as spending. Import LemFi's statement to record every transfer and match it to the bank payment behind it."
      />

      <section className={`${card} mb-6`}>
        <h2 className="mb-1 text-sm font-medium">Import a LemFi statement</h2>
        <p className="mb-3 text-sm text-zinc-500">
          In the LemFi app: profile, Account Statement, the GBP account, any date range, CSV. Importing the same months again adds nothing twice.
        </p>
        <LemfiStatementForm />
      </section>

      {waiting.length > 0 && (
        <section className={`${card} mb-6`}>
          <h2 className="mb-1 text-sm font-medium">LemFi payments waiting for details ({waiting.length})</h2>
          <p className="mb-3 text-sm text-zinc-500">Import a newer LemFi statement to record them, or add one by hand.</p>
          <ul className="space-y-4">
            {waiting.map((w) => (
              <li key={w.transactionId}>
                <p className="mb-2 text-sm">
                  {formatDate(w.localDate)} · {w.account} · <span className="tabular-nums">{formatMoney(w.paidMinor)}</span>
                </p>
                <RemittanceForm funding={{ transactionId: w.transactionId, localDate: w.localDate, paid: (w.paidMinor / 100).toFixed(2) }} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <details className={`${card} mb-6`}>
        <summary className="cursor-pointer text-sm font-medium">Add a transfer by hand</summary>
        <p className="mb-3 mt-1 text-sm text-zinc-500">For one paid from an account that isn&rsquo;t here. If a matching LemFi payment is found, it&rsquo;s linked.</p>
        <RemittanceForm />
      </details>

      {list.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-zinc-300 p-10 text-center text-sm text-zinc-500 dark:border-zinc-700">No transfers recorded yet.</p>
      ) : (
        <>
          <div className="mb-6 grid gap-3 lg:grid-cols-2">
            <Totals title="By purpose" rows={byPurpose} first="Purpose" />
            <Totals title="By year" rows={byYear} />
            <Totals title={`By month (last ${Math.min(MONTHS_SHOWN, byMonth.length)})`} rows={byMonth.slice(0, MONTHS_SHOWN)} />
          </div>
          <ul className="divide-y divide-zinc-200 rounded-2xl border border-zinc-200 text-sm dark:divide-zinc-800 dark:border-zinc-800">
            {list.map((r) => (
              <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-2">
                <div className="min-w-0">
                  <p>
                    {formatDate(r.sentOn)}
                    {r.recipientName ? ` · ${r.recipientName}` : ""}
                  </p>
                  <ChangePurpose remittanceId={r.id} purpose={r.purpose} recipient={r.recipientName} />
                  <p className="text-xs text-zinc-500">
                    {r.receiveAmountMinor === null ? "Rupees not entered" : `Fee ${formatMoney(r.feeMinor)} · rate ${effectiveRateOf(r)?.toFixed(2)} after fees`}
                    {r.fundingAccount ? ` · paid from ${r.fundingAccount}` : " · no bank payment linked"}
                  </p>
                </div>
                <div className="flex items-baseline gap-4">
                  <div className="text-right">
                    <p className="tabular-nums">{formatMoney(totalPaidMinor(r))}</p>
                    {r.receiveAmountMinor !== null && <p className="text-xs tabular-nums text-zinc-500">{pkr(r.receiveAmountMinor)}</p>}
                  </div>
                  <DeleteRemittanceButton id={r.id} />
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
