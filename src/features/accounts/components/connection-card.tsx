import { cardClass, formatMoney } from "@/components/ui";
import type { ConnectionSummary } from "@/domain/connections";
import { nextSyncAt } from "@/domain/scheduling";
import { ConnectionActions } from "./connection-actions";
import { formatTime, isAwaitingApproval, reconnectHref, statusOf } from "./labels";
import { MonzoFinishForm } from "./monzo-finish-form";

/** One bank: how its syncing is going, what you can do about it, and its accounts with their balances. */
export function ConnectionCard({ connection: c }: { connection: ConnectionSummary }) {
  const awaiting = isAwaitingApproval(c);
  const status = statusOf(c);
  const next = nextSyncAt(c);
  const failed = c.lastError && (c.status !== "active" || c.consecutiveFailures > 0);

  return (
    <li className={`overflow-hidden ${cardClass}`}>
      <div className="p-4 sm:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h3 className="font-medium">{c.institutionName}</h3>
          <p className={`flex items-center gap-2 text-sm font-medium ${status.tone}`}>
            <span className="size-2 rounded-full bg-current" aria-hidden />
            {status.label}
          </p>
        </div>
        <p className="mt-1 text-sm text-muted">
          {c.lastSuccessAt ? `Last synced ${formatTime(c.lastSuccessAt)}` : "Not synced yet"}
          {next && ` · next one due ${formatTime(next)}`}
        </p>
        {failed && c.status !== "disabled" && <p className="mt-1 text-sm break-words text-negative">{c.lastError}</p>}
        {awaiting && <MonzoFinishForm connectionId={c.id} />}
        {c.status !== "disabled" && (
          <ConnectionActions
            connectionId={c.id}
            integration={c.integration}
            bank={c.institutionName}
            canSync={!awaiting}
            reconnectHref={c.status === "needs_reauth" ? reconnectHref(c) : undefined}
          />
        )}
      </div>
      {c.accounts.length > 0 && (
        <ul className="divide-y divide-line border-t border-line text-sm">
          {c.accounts.map((a) => (
            <li key={a.id} className="flex items-baseline justify-between gap-4 px-4 py-3 sm:px-5">
              <span className="min-w-0 break-words">{a.displayName}</span>
              {a.balanceMinor === null ? (
                <span className="shrink-0 text-muted">No balance yet</span>
              ) : (
                <span className="shrink-0 font-medium tabular-nums">{formatMoney(a.balanceMinor, a.currency)}</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}
