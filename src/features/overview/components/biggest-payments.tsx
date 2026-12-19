import { formatMoney } from "@/components/ui";
import type { Dashboard } from "@/domain/dashboard";

const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** The period's biggest payments. */
export function BiggestPayments({ rows }: { rows: Dashboard["biggest"] }) {
  if (rows.length === 0) return <p className="text-sm text-muted">No payments in this period.</p>;
  return (
    <ul className="divide-y divide-line text-sm">
      {rows.map((r) => (
        <li key={r.id} className="flex items-baseline justify-between gap-3 py-1.5">
          <div className="min-w-0">
            <p className="truncate">{r.description}</p>
            <p className="truncate text-xs text-muted">
              {dateFormat.format(new Date(`${r.localDate}T00:00:00Z`))} · {r.account}
              {r.category ? ` · ${r.category}` : ""}
            </p>
          </div>
          <span className="shrink-0 tabular-nums">{formatMoney(r.spentMinor)}</span>
        </li>
      ))}
    </ul>
  );
}
