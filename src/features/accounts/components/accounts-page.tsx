import { buttonClass, Card, Money, Notice, PageHeader } from "@/components/ui";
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
  active: { label: "Connected", tone: "bg-positive-soft text-positive" },
  needs_reauth: { label: "Reconnect needed", tone: "bg-warning-soft text-warning" },
  error: { label: "Sync failing", tone: "bg-negative-soft text-negative" },
  awaiting: { label: "Waiting for approval", tone: "bg-warning-soft text-warning" },
  disabled: { label: "Disconnected", tone: "bg-raised text-secondary" },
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
        <Notice tone={notice.ok ? "success" : "error"} className="mb-6">
          {notice.text}
        </Notice>
      )}

      <div className="space-y-4">
        {connections.map((c) => (
          <ConnectionCard key={c.id} connection={c} />
        ))}
      </div>

      <Card className="mt-8">
        <h2 className="mb-3 font-medium">{monzo && monzo.status !== "disabled" ? "Reconnect Monzo" : "Connect Monzo"}</h2>
        {monzoReady ? (
          <>
            <a href="/api/connect/monzo/start" className={buttonClass()}>
              <Link2 className="size-4" />
              {monzo && monzo.status !== "disabled" ? "Sign in to Monzo again" : "Connect Monzo"}
            </a>
            <p className="mt-3 text-xs text-muted">
              You sign in on Monzo&apos;s own page, then approve access in the Monzo app. This app gets read-only access and
              never sees your Monzo password or PIN. Accounts you already imported from Monzo CSVs are taken over, without
              duplicates.
            </p>
          </>
        ) : (
          <p className="text-sm text-muted">
            Create an OAuth client at developers.monzo.com (confidential, redirect URL{" "}
            <code className="font-mono text-xs wrap-anywhere">http://localhost:3000/api/connect/monzo/callback</code>), put its id and secret in <code className="font-mono text-xs wrap-anywhere">.env</code> as{" "}
            <code className="font-mono text-xs wrap-anywhere">MONZO_CLIENT_ID</code> and <code className="font-mono text-xs wrap-anywhere">MONZO_CLIENT_SECRET</code>, and restart the app.
          </p>
        )}
      </Card>

      <Card className="mt-4">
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
                    className={buttonClass()}
                  >
                    <Link2 className="size-4" />
                    {existing ? `Reconnect ${ENABLE_BANKING_BANKS[bank].label}` : `Connect ${ENABLE_BANKING_BANKS[bank].label}`}
                  </a>
                );
              })}
            </div>
            <p className="mt-3 text-xs text-muted">
              Through Enable Banking (Open Banking, read-only). You sign in on your bank&apos;s own page; this app never sees
              your password. Access lasts up to 90 days, then you reconnect. Your CSV-imported history is kept, and the
              live connection takes over from the day after your last import.
            </p>
          </>
        ) : (
          <p className="text-sm text-muted">
            Run the app with <code className="font-mono text-xs wrap-anywhere">npm run dev:https</code> and <code className="font-mono text-xs wrap-anywhere">APP_ORIGIN=https://localhost:3000</code>, then register an
            application in the Enable Banking Control Panel (redirect URL{" "}
            <code className="font-mono text-xs wrap-anywhere">https://localhost:3000/api/connect/enable-banking/callback</code>), put its id and the path to its{" "}
            <code className="font-mono text-xs wrap-anywhere">.pem</code> key in <code className="font-mono text-xs wrap-anywhere">.env</code> as <code className="font-mono text-xs wrap-anywhere">ENABLE_BANKING_APP_ID</code> and{" "}
            <code className="font-mono text-xs wrap-anywhere">ENABLE_BANKING_PRIVATE_KEY_PATH</code>, and restart the app. Until then, use CSV import for these banks.
          </p>
        )}
      </Card>

      <Card className="mt-4">
        <h2 className="mb-3 font-medium">{starling && starling.status !== "disabled" ? "Replace Starling token" : "Connect Starling"}</h2>
        <StarlingConnectForm scopes={STARLING_SCOPES} reconnect={Boolean(starling && starling.status !== "disabled")} />
      </Card>
    </>
  );
}

function ConnectionCard({ connection: c }: { connection: ConnectionSummary }) {
  const live = c.status !== "disabled";
  const awaitingApproval = c.integration === "monzo_api" && c.status === "active" && !c.lastSuccessAt;
  const status = awaitingApproval ? STATUS.awaiting! : (STATUS[c.status] ?? STATUS.error!);
  const next = nextSyncAt(c);
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="flex items-center gap-2 font-medium">
            {c.institutionName}
            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${status.tone}`}>{status.label}</span>
          </h2>
          <p className="mt-1 text-xs text-muted">
            {c.lastSuccessAt ? `Last synced ${timeFormat.format(c.lastSuccessAt)}` : "Not synced yet"}
            {c.lastError && (c.status !== "active" || c.consecutiveFailures > 0) ? ` · ${c.lastError}` : ""}
            {next ? ` · Next automatic sync ${timeFormat.format(next)}` : ""}
          </p>
        </div>
        <ConnectionActions connectionId={c.id} integration={c.integration} canSync={live && !awaitingApproval} canDisconnect={live} />
      </div>
      {awaitingApproval && <MonzoFinishForm connectionId={c.id} />}
      {c.accounts.length > 0 && (
        <ul className="mt-4 divide-y divide-line">
          {c.accounts.map((a) => (
            <li key={a.id} className="flex items-center justify-between py-2 text-sm">
              <span>{a.displayName}</span>
              {a.balanceMinor === null ? <span className="text-muted">No balance yet</span> : <Money minor={a.balanceMinor} currency={a.currency} />}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
