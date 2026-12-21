import Link from "next/link";
import { Card, cardClass, EmptyState, formatMoney, LeadFigure, LedgerSection, PageHeader, SideFigure, SideFigures } from "@/components/ui";
import type { SharedBill, SharedPayment } from "@/domain/shared-spending";
import { loadSharedBillsPage } from "../server/queries";
import { LinkForm, PaymentButton } from "./link-forms";

const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const formatDate = (d: string) => dateFormat.format(new Date(`${d}T00:00:00Z`));
const billMoney = (b: SharedBill, minor: number) => formatMoney(minor, b.currency);
const paymentLabel = (p: SharedPayment) => `${formatDate(p.date)} · ${formatMoney(p.amountMinor, p.currency)} · ${p.description} · ${p.account}`;

/** Totals by currency, e.g. "PKR 4,000 and US$20.00". */
function byCurrency(bills: readonly SharedBill[]): string {
  const totals = new Map<string, number>();
  for (const b of bills) totals.set(b.currency, (totals.get(b.currency) ?? 0) + b.owedMinor);
  return [...totals].map(([c, minor]) => formatMoney(minor, c)).join(" and ");
}

function Row({ title, detail, amount, children }: { title: string; detail: string; amount: string; children?: React.ReactNode }) {
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-0.5 px-4 py-3 text-sm sm:px-5">
      <p className="font-medium break-words">{title}</p>
      <p className="text-right tabular-nums">{amount}</p>
      <p className="col-span-full text-xs text-muted">{detail}</p>
      {children && <div className="col-span-full mt-1">{children}</div>}
    </li>
  );
}

function Folded({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details className={`overflow-hidden ${cardClass}`}>
      <summary className="cursor-pointer px-4 py-3 text-sm text-secondary hover:text-ink sm:px-5">{title}</summary>
      <ul className="divide-y divide-line border-t border-line">{children}</ul>
    </details>
  );
}

/** Splitwise bills, and which of your payments paid them: only your share of those counts as spending. */
export async function SharedBillsPage() {
  const { shared: s, candidates, unlinked } = await loadSharedBillsPage();
  const matched = [...s.payments.values()].sort((a, b) => b.payment.date.localeCompare(a.payment.date));
  const lessMinor = matched.reduce((n, m) => n + m.payment.amountMinor - m.shareMinor, 0);
  const othersMinor = s.othersPaid.reduce((n, b) => n + b.owedMinor, 0);
  const nothing = matched.length + s.unmatched.length + s.othersPaid.length + s.notInPounds.length === 0;

  return (
    <>
      <PageHeader
        title="Shared bills"
        description="Bills split on Splitwise count as spending only up to your share. What friends owe you for the rest is in Loans."
      />
      {nothing ? (
        <EmptyState>
          No Splitwise bills from the days your accounts cover. Import your Splitwise export on the{" "}
          <Link href="/loans" className="text-accent hover:underline">
            Loans
          </Link>{" "}
          page.
        </EmptyState>
      ) : (
        <div className="space-y-4">
          <Card className="sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-x-12 gap-y-6">
              <LeadFigure label="Taken off your spending" minor={lessMinor}>
                <p className="mt-2 text-sm text-muted">
                  The part of {matched.length} {matched.length === 1 ? "payment" : "payments"} that friends owe you for
                </p>
              </LeadFigure>
              <SideFigures>
                <SideFigure label="Bills others paid" value={formatMoney(othersMinor)}>
                  <span className="mt-1 block text-sm text-muted">your share, added</span>
                </SideFigure>
                {s.notInPounds.length > 0 && (
                  <SideFigure label="Not in pound totals" value={byCurrency(s.notInPounds)}>
                    <span className="mt-1 block text-sm text-muted">your share, not converted</span>
                  </SideFigure>
                )}
              </SideFigures>
            </div>
          </Card>

          {s.unmatched.length > 0 && (
            <div className={`overflow-hidden ${cardClass}`}>
              <LedgerSection id="unmatched" title="Bills you paid, no payment found" note="not counted until you link one" totalLabel="" total="">
                {s.unmatched.map((b) => {
                  const options = candidates.get(b.id) ?? [];
                  return (
                    <Row key={b.id} title={b.description} detail={`${formatDate(b.date)} · you paid ${billMoney(b, b.paidMinor)}, your share ${billMoney(b, b.owedMinor)}`} amount={billMoney(b, b.costMinor)}>
                      {options.length > 0 ? (
                        <LinkForm expenseId={b.id} options={options.map((p) => ({ id: p.id, label: paymentLabel(p) }))} what={b.description} />
                      ) : (
                        <p className="text-xs text-muted">No payment within a week of it. Paid in cash, or from an account that isn&rsquo;t here.</p>
                      )}
                    </Row>
                  );
                })}
              </LedgerSection>
            </div>
          )}

          {matched.length > 0 && (
            <div className={`overflow-hidden ${cardClass}`}>
              <LedgerSection id="matched" title="Bills you paid" note="your share counts" totalLabel="Taken off" total={formatMoney(lessMinor)}>
                {matched.map(({ bill: b, payment: p, shareMinor, byHand }) => (
                  <Row
                    key={p.id}
                    title={b.description}
                    detail={`${formatDate(p.date)} · ${p.description} · ${p.account}${byHand ? " · linked by you" : ""}`}
                    amount={`${formatMoney(shareMinor, p.currency)} of ${formatMoney(p.amountMinor, p.currency)}`}
                  >
                    <PaymentButton transactionId={p.id} action={byHand ? "forget" : "unlink"} label={byHand ? "Undo link" : "Not this bill"} what={b.description} />
                  </Row>
                ))}
              </LedgerSection>
            </div>
          )}

          {s.othersPaid.length > 0 && (
            <Folded title={`Bills others paid (${s.othersPaid.length}), your share counted`}>
              {[...s.othersPaid].reverse().map((b) => (
                <Row key={b.id} title={b.description} detail={`${formatDate(b.date)} · ${b.category?.name ?? "Shared with friends"} · of ${billMoney(b, b.costMinor)}`} amount={billMoney(b, b.owedMinor)} />
              ))}
            </Folded>
          )}
          {s.notInPounds.length > 0 && (
            <Folded title={`In other currencies (${s.notInPounds.length}), not in pound totals`}>
              {[...s.notInPounds].reverse().map((b) => (
                <Row key={b.id} title={b.description} detail={`${formatDate(b.date)} · ${b.category?.name ?? "Shared with friends"} · of ${billMoney(b, b.costMinor)}`} amount={billMoney(b, b.owedMinor)} />
              ))}
            </Folded>
          )}
          {unlinked.length > 0 && (
            <Folded title={`Payments you said aren't shared (${unlinked.length})`}>
              {unlinked.map((p) => (
                <Row key={p.id} title={p.description} detail={`${formatDate(p.date)} · ${p.account}`} amount={formatMoney(p.amountMinor, p.currency)}>
                  <PaymentButton transactionId={p.id} action="forget" label="Match again" what={p.description} />
                </Row>
              ))}
            </Folded>
          )}
          {s.countFrom && <p className="text-xs text-muted">Bills from before {formatDate(s.countFrom)}, when your account history starts, are left out.</p>}
        </div>
      )}
    </>
  );
}
