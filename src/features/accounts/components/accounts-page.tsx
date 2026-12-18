import { Money, PageHeader } from "@/components/ui";
import { Link2 } from "lucide-react";
import { STARLING_SCOPES } from "@/data";
import type { ConnectionSummary } from "@/domain/connections";
import { nextSyncAt } from "@/domain/scheduling";
import { loadConnections } from "../server/queries";
import { ENABLE_BANKING_BANKS, enableBankingReady, monzoConfigFromEnv } from "../server/deps";
import { ConnectionActions } from "./connection-actions";
import { MonzoFinishForm } from "./monzo-finish-form";
import { StarlingConnectForm } from "./starling-connect-form";

const timeFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/London" });

const STATUS: Record<string, { label: string; tone: string }> = {
  active: { label: "Connected", tone: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300" },
  needs_reauth: { label: "Reconnect needed", tone: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300" },
  error: { label: "Sync failing", tone: "bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-300" },
  awaiting: { label: "Waiting for approval", tone: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300" },
  disabled: { label: "Disconnected", tone: "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400" },
};

const MONZO_RESULTS: Record<string, { ok: boolean; text: string }> = {
  approve: { ok: true, text: "Signed in to Monzo. Now approve access in the Monzo app and press Finish connecting below." },
  expired: { ok: false, text: "That Monzo sign-in had expired or didn't start here. Please connect again." },
  cancelled: { ok: false, text: "The Monzo sign-in was cancelled. Nothing was saved." },
  failed: { ok: false, text: "Monzo didn't accept the sign-in. Nothing was saved. Please try again." },
  "not-configured": { ok: false, text: "Add MONZO_CLIENT_ID and MONZO_CLIENT_SECRET to .env, then restart the app." },
};

const EB_RESULTS: Record<string, { ok: boolean; text: (bank: string) => string }> = {
  connected: { ok: true, text: (b) => `${b} connected and synced. Days already covered by your CSV imports were skipped, so nothing is counted twice.` },
  "sync-failed": { ok: false, text: (b) => `${b} is connected, but the first sync failed. Press Sync now to try again.` },
  expired: { ok: false, text: () => "That bank sign-in had expired or didn't start here. Please connect again." },
  cancelled: { ok: false, text: (b) => `The ${b} sign-in was cancelled. Nothing was saved.` },
  failed: { ok: false, text: (b) => `Couldn't connect ${b}. Nothing was saved. Please try again.` },
  "not-listed": { ok: false, text: (b) => `Enable Banking doesn't list ${b} for personal UK accounts. Keep using CSV import for it.` },
  "not-configured": { ok: false, text: () => "Set ENABLE_BANKING_APP_ID and ENABLE_BANKING_PRIVATE_KEY_PATH in .env, then restart the app." },
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export async function AccountsPage({ searchParams }: { searchParams: SearchParams }) {
  const [connections, params] = await Promise.all([loadConnections(), searchParams]);
  const starling = connections.find((c) => c.institutionId === "starling");
  const monzo = connections.find((c) => c.institutionId === "monzo" && c.integration === "monzo_api");
  const monzoReady = monzoConfigFromEnv() !== null;
  const ebReady = enableBankingReady();
  const ebBank = typeof params.bank === "string" && params.bank in ENABLE_BANKING_BANKS ? ENABLE_BANKING_BANKS[params.bank as keyof typeof ENABLE_BANKING_BANKS].label : "The bank";
  const ebResult = typeof params.eb === "string" ? EB_RESULTS[params.eb] : undefined;
  const notice =
    (typeof params.monzo === "string" ? MONZO_RESULTS[params.monzo] : undefined) ??
    (ebResult ? { ok: ebResult.ok, text: ebResult.text(ebBank) } : undefined);

  return (
    <>
      <PageHeader title="Accounts" description="Live bank connections, balances and sync status." />

      {notice && (
        <p
          role={notice.ok ? "status" : "alert"}
          className={`mb-6 rounded-xl p-4 text-sm ${notice.ok ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300" : "bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-400"}`}
        >
          {notice.text}
        </p>
      )}

      <div className="space-y-4">
        {connections.map((c) => (
          <ConnectionCard key={c.id} connection={c} />
        ))}
      </div>

      <section className="mt-8 rounded-2xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
        <h2 className="mb-3 font-medium">{monzo && monzo.status !== "disabled" ? "Reconnect Monzo" : "Connect Monzo"}</h2>
        {monzoReady ? (
          <>
            <a
              href="/api/connect/monzo/start"
              className="inline-flex items-center gap-2 rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white hover:bg-brand-600"
            >
              <Link2 className="size-4" />
              {monzo && monzo.status !== "disabled" ? "Sign in to Monzo again" : "Connect Monzo"}
            </a>
            <p className="mt-3 text-xs text-zinc-500">
              You sign in on Monzo&apos;s own page, then approve access in the Monzo app. This app gets read-only access and
              never sees your Monzo password or PIN. Accounts you already imported from Monzo CSVs are taken over, without
              duplicates.
            </p>
          </>
        ) : (
          <p className="text-sm text-zinc-500">
            Create an OAuth client at developers.monzo.com (confidential, redirect URL{" "}
            <code>http://localhost:3000/api/connect/monzo/callback</code>), put its id and secret in <code>.env</code> as{" "}
            <code>MONZO_CLIENT_ID</code> and <code>MONZO_CLIENT_SECRET</code>, and restart the app.
          </p>
        )}
      </section>

      <section className="mt-4 rounded-2xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
        <h2 className="mb-3 font-medium">Barclays and American Express</h2>
        {ebReady ? (
          <>
            <div className="flex flex-wrap gap-3">
              {(Object.keys(ENABLE_BANKING_BANKS) as (keyof typeof ENABLE_BANKING_BANKS)[]).map((bank) => {
                const existing = connections.find((c) => c.institutionId === bank && c.integration === "enable_banking" && c.status !== "disabled");
                return (
                  <a
                    key={bank}
                    href={`/api/connect/enable-banking/start?bank=${bank}`}
                    className="inline-flex items-center gap-2 rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white hover:bg-brand-600"
                  >
                    <Link2 className="size-4" />
                    {existing ? `Reconnect ${ENABLE_BANKING_BANKS[bank].label}` : `Connect ${ENABLE_BANKING_BANKS[bank].label}`}
                  </a>
                );
              })}
            </div>
            <p className="mt-3 text-xs text-zinc-500">
              Through Enable Banking (Open Banking, read-only). You sign in on your bank&apos;s own page; this app never sees
              your password. Access lasts up to 90 days, then you reconnect. Your CSV-imported history is kept, and the
              live connection takes over from the day after your last import.
            </p>
          </>
        ) : (
          <p className="text-sm text-zinc-500">
            Run the app with <code>npm run dev:https</code> and <code>APP_ORIGIN=https://localhost:3000</code>, then register an
            application in the Enable Banking Control Panel (redirect URL{" "}
            <code>https://localhost:3000/api/connect/enable-banking/callback</code>), put its id and the path to its{" "}
            <code>.pem</code> key in <code>.env</code> as <code>ENABLE_BANKING_APP_ID</code> and{" "}
            <code>ENABLE_BANKING_PRIVATE_KEY_PATH</code>, and restart the app. Until then, use CSV import for these banks.
          </p>
        )}
      </section>

      <section className="mt-4 rounded-2xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
        <h2 className="mb-3 font-medium">{starling && starling.status !== "disabled" ? "Replace Starling token" : "Connect Starling"}</h2>
        <StarlingConnectForm scopes={STARLING_SCOPES} reconnect={Boolean(starling && starling.status !== "disabled")} />
      </section>
    </>
  );
}

function ConnectionCard({ connection: c }: { connection: ConnectionSummary }) {
  const live = c.status !== "disabled";
  const awaitingApproval = c.integration === "monzo_api" && c.status === "active" && !c.lastSuccessAt;
  const status = awaitingApproval ? STATUS.awaiting! : (STATUS[c.status] ?? STATUS.error!);
  const next = nextSyncAt(c);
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
            {c.lastError && (c.status !== "active" || c.consecutiveFailures > 0) ? ` · ${c.lastError}` : ""}
            {next ? ` · Next automatic sync ${timeFormat.format(next)}` : ""}
          </p>
        </div>
        <ConnectionActions connectionId={c.id} integration={c.integration} canSync={live && !awaitingApproval} canDisconnect={live} />
      </div>
      {awaitingApproval && <MonzoFinishForm connectionId={c.id} />}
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
