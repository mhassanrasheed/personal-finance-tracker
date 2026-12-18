import { Money, PageHeader } from "@/components/ui";
import { STARLING_SCOPES } from "@/data";
import type { ConnectionSummary } from "@/domain/connections";
import { loadConnections } from "../server/queries";
import { ConnectionActions } from "./connection-actions";
import { StarlingConnectForm } from "./starling-connect-form";

const timeFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/London" });

const STATUS: Record<string, { label: string; tone: string }> = {
  active: { label: "Connected", tone: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300" },
  needs_reauth: { label: "Reconnect needed", tone: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300" },
  error: { label: "Sync failing", tone: "bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-300" },
  disabled: { label: "Disconnected", tone: "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400" },
};

export async function AccountsPage() {
  const connections = await loadConnections();
  const starling = connections.find((c) => c.institutionId === "starling");

  return (
    <>
      <PageHeader title="Accounts" description="Live bank connections, balances and sync status." />

      <div className="space-y-4">
        {connections.map((c) => (
          <ConnectionCard key={c.id} connection={c} />
        ))}
      </div>

      <section className="mt-8 rounded-2xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
        <h2 className="mb-3 font-medium">{starling && starling.status !== "disabled" ? "Replace Starling token" : "Connect Starling"}</h2>
        <StarlingConnectForm scopes={STARLING_SCOPES} reconnect={Boolean(starling && starling.status !== "disabled")} />
      </section>

      <p className="mt-6 text-sm text-zinc-500">
        Monzo, Barclays and Amex live connections are coming next. Until then, use CSV import for those banks.
      </p>
    </>
  );
}

function ConnectionCard({ connection: c }: { connection: ConnectionSummary }) {
  const status = STATUS[c.status] ?? STATUS.error!;
  const live = c.status !== "disabled";
  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="flex items-center gap-2 font-medium">
            {c.institutionName}
            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${status.tone}`}>{status.label}</span>
          </h2>
          <p className="mt-1 text-xs text-zinc-500">
            {c.lastSuccessAt ? `Last synced ${timeFormat.format(c.lastSuccessAt)}` : "Not synced yet"}
            {c.lastError && c.status !== "active" ? ` · ${c.lastError}` : ""}
          </p>
        </div>
        <ConnectionActions connectionId={c.id} integration={c.integration} canSync={live} />
      </div>
      {c.accounts.length > 0 && (
        <ul className="mt-4 divide-y divide-zinc-100 dark:divide-zinc-800">
          {c.accounts.map((a) => (
            <li key={a.id} className="flex items-center justify-between py-2 text-sm">
              <span>{a.displayName}</span>
              {a.balanceMinor === null ? <span className="text-zinc-400">No balance yet</span> : <Money minor={a.balanceMinor} currency={a.currency} />}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
