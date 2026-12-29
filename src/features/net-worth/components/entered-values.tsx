import { Card, formatMoney } from "@/components/ui";
import type { NetWorthPageData } from "@/domain/net-worth";
import { dayName } from "./labels";
import { BalanceEntries, InvestmentEntries, NewInvestment } from "./value-forms";

function Entry({ name, latest, open, children }: { name: string; latest?: { day: string; valueMinor: number }; open: boolean; children: React.ReactNode }) {
  return (
    <details open={open} className="border-t border-line py-3 text-sm">
      <summary className="cursor-pointer">
        <span className="font-medium">{name}</span>
        <span className="text-muted">{latest ? ` · ${formatMoney(latest.valueMinor)} on ${dayName(latest.day)}` : " · no balance yet"}</span>
      </summary>
      <div className="mt-3">{children}</div>
    </details>
  );
}

/** The balances and values the app can't read for itself, and the forms to enter them. */
export function EnteredValues({ data: d }: { data: NetWorthPageData }) {
  return (
    <Card id="entered" className="scroll-mt-20 sm:p-6">
      <h2 className="text-sm font-medium">Entered by you</h2>
      <p className="mt-1 mb-4 max-w-2xl text-sm text-muted">
        What the app can&apos;t read from a bank. Payments after the date you enter are added on, so an account only needs a new balance now and then. An
        investment&apos;s growth only shows when you enter a new value, so once a month works well.
      </p>
      {d.byHand.map(({ account, entries }) => (
        <Entry key={account.id} name={account.name} latest={entries[0]} open={entries.length === 0}>
          <BalanceEntries accountId={account.id} name={account.name} today={d.today} entries={entries.map(({ day, valueMinor }) => ({ day, valueMinor }))} />
        </Entry>
      ))}
      {d.investments.map(({ name, entries }) => (
        <Entry key={name} name={name} latest={entries[0]} open={false}>
          <InvestmentEntries name={name} today={d.today} entries={entries.map(({ id, day, valueMinor }) => ({ id, day, valueMinor }))} />
        </Entry>
      ))}
      <details open={d.investments.length === 0} className="border-t border-line pt-3 text-sm">
        <summary className="w-fit cursor-pointer text-secondary hover:text-ink">Add an investment</summary>
        <div className="mt-3">
          <NewInvestment today={d.today} />
        </div>
      </details>
    </Card>
  );
}
