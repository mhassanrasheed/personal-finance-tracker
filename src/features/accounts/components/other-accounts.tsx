import { cardClass } from "@/components/ui";
import type { OtherAccount } from "@/domain/connections";
import { formatDay } from "./labels";

/** Whether the account is simply called after its bank, so the bank needn't be named again. */
const sameName = (a: OtherAccount) => a.displayName.includes(a.institutionName) || a.institutionName.includes(a.displayName);

/** Accounts with no live bank behind them, or hidden ones, with the days their transactions cover. */
export function OtherAccounts({ id, title, description, accounts }: { id: string; title: string; description: React.ReactNode; accounts: OtherAccount[] }) {
  if (accounts.length === 0) return null;
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="text-base font-medium">
        {title}
      </h2>
      <p className="mt-1 mb-3 text-sm text-muted">{description}</p>
      <ul className={`divide-y divide-line text-sm ${cardClass}`}>
        {accounts.map((a) => (
          <li key={a.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3 sm:px-5">
            <span className="font-medium">
              {a.displayName}
              {!sameName(a) && <span className="font-normal text-muted"> · {a.institutionName}</span>}
            </span>
            <span className="text-muted tabular-nums">
              {a.firstDay && a.lastDay
                ? `${a.transactions.toLocaleString("en-GB")} transaction${a.transactions === 1 ? "" : "s"}, ${formatDay(a.firstDay)} to ${formatDay(a.lastDay)}`
                : "No transactions"}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
