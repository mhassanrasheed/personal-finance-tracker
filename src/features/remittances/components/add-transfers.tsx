import { Card, cardClass, formatMoney } from "@/components/ui";
import type { WaitingPayment } from "@/domain/remittances";
import { formatDate } from "./format";
import { LemfiStatementForm } from "./lemfi-statement-form";
import { RemittanceForm } from "./remittance-form";

/** The ways to record transfers: LemFi's statement, a bank payment still waiting for details, or by hand. */
export function AddTransfers({ waiting }: { waiting: WaitingPayment[] }) {
  return (
    <section id="add" aria-labelledby="add-title" className="scroll-mt-20 md:scroll-mt-4">
      <h2 id="add-title" className="mb-3 text-base font-medium">
        Add transfers
      </h2>
      <div className="space-y-4">
        <Card>
          <h3 className="mb-1 text-sm font-medium">Import a LemFi statement</h3>
          <p className="mb-4 max-w-2xl text-sm text-muted">
            In the LemFi app: profile, Account Statement, the GBP account, any date range, CSV. Importing the same months again adds nothing twice.
          </p>
          <LemfiStatementForm />
        </Card>

        {waiting.length > 0 && (
          <div id="waiting" className={`scroll-mt-20 md:scroll-mt-4 ${cardClass}`}>
            <div className="p-4 sm:p-5">
              <h3 className="mb-1 text-sm font-medium">Payments waiting for details ({waiting.length})</h3>
              <p className="text-sm text-muted">Import a newer LemFi statement to record these, or open one to fill it in by hand.</p>
            </div>
            <ul className="divide-y divide-line border-t border-line">
              {waiting.map((w) => (
                <li key={w.transactionId}>
                  <details>
                    <summary className="cursor-pointer px-4 py-3 text-sm hover:text-accent sm:px-5">
                      {formatDate(w.localDate)} · {w.account} · <span className="tabular-nums">{formatMoney(w.paidMinor)}</span>
                    </summary>
                    <div className="px-4 pt-1 pb-5 sm:px-5">
                      <RemittanceForm funding={{ transactionId: w.transactionId, localDate: w.localDate, paid: (w.paidMinor / 100).toFixed(2) }} />
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          </div>
        )}

        <details className={`p-4 sm:p-5 ${cardClass}`}>
          <summary className="cursor-pointer text-sm font-medium">Add a transfer by hand</summary>
          <p className="mt-2 mb-4 text-sm text-muted">For one paid from an account that isn&rsquo;t here. If a matching LemFi payment is found, it&rsquo;s linked.</p>
          <RemittanceForm />
        </details>
      </div>
    </section>
  );
}
