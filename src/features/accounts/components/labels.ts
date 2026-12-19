import type { ConnectionSummary } from "@/domain/connections";

const timeFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
const dayFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export const formatTime = (d: Date) => timeFormat.format(d);
export const formatDay = (d: string) => dayFormat.format(new Date(`${d}T00:00:00Z`));

/** Signed in to Monzo, but not yet approved in the Monzo app. */
export const isAwaitingApproval = (c: ConnectionSummary) => c.integration === "monzo_api" && c.status === "active" && !c.lastSuccessAt;

const STATUS: Record<ConnectionSummary["status"], { label: string; tone: string }> = {
  active: { label: "Connected", tone: "text-positive" },
  needs_reauth: { label: "Reconnect needed", tone: "text-warning" },
  error: { label: "Sync failing", tone: "text-negative" },
  disabled: { label: "Disconnected", tone: "text-muted" },
};

export const statusOf = (c: ConnectionSummary) => (isAwaitingApproval(c) ? { label: "Waiting for approval", tone: "text-warning" } : STATUS[c.status]);

export const MONZO_START = "/api/connect/monzo/start";
export const enableBankingStart = (bank: string) => `/api/connect/enable-banking/start?bank=${bank}`;
export const STARLING_FORM = "connect-starling";

/** Where you go to connect this bank again. */
export function reconnectHref(c: ConnectionSummary): string {
  if (c.integration === "monzo_api") return MONZO_START;
  return c.integration === "enable_banking" ? enableBankingStart(c.institutionId) : `#${STARLING_FORM}`;
}

interface Result {
  ok: boolean;
  text: string;
}

const MONZO_RESULTS: Record<string, Result> = {
  approve: { ok: true, text: "Signed in to Monzo. Now approve access in the Monzo app and press Finish connecting below." },
  expired: { ok: false, text: "That Monzo sign-in had expired or didn't start here. Please connect again." },
  cancelled: { ok: false, text: "The Monzo sign-in was cancelled. Nothing was saved." },
  failed: { ok: false, text: "Monzo didn't accept the sign-in. Nothing was saved. Please try again." },
  "not-configured": { ok: false, text: "Add MONZO_CLIENT_ID and MONZO_CLIENT_SECRET to .env, then restart the app." },
};

const BANK_RESULTS: Record<string, { ok: boolean; text: (bank: string) => string }> = {
  connected: { ok: true, text: (b) => `${b} connected and synced. Days already covered by your CSV imports were skipped, so nothing is counted twice.` },
  "sync-failed": { ok: false, text: (b) => `${b} is connected, but the first sync failed. Press Sync now to try again.` },
  expired: { ok: false, text: () => "That bank sign-in had expired or didn't start here. Please connect again." },
  cancelled: { ok: false, text: (b) => `The ${b} sign-in was cancelled. Nothing was saved.` },
  failed: { ok: false, text: (b) => `Couldn't connect ${b}. Nothing was saved. Please try again.` },
  "not-listed": { ok: false, text: (b) => `Enable Banking doesn't list ${b} for personal UK accounts. Keep using CSV import for it.` },
  "not-configured": { ok: false, text: () => "Set ENABLE_BANKING_APP_ID and ENABLE_BANKING_PRIVATE_KEY_PATH in .env, then restart the app." },
};

/** How a bank sign-in went, from the address it sent you back to. */
export function signInResult(params: Record<string, string | string[] | undefined>, bankName: (id: string) => string | undefined): Result | null {
  const { monzo, eb, bank } = params;
  if (typeof monzo === "string" && Object.hasOwn(MONZO_RESULTS, monzo)) return MONZO_RESULTS[monzo]!;
  if (typeof eb !== "string" || !Object.hasOwn(BANK_RESULTS, eb)) return null;
  const { ok, text } = BANK_RESULTS[eb]!;
  return { ok, text: text((typeof bank === "string" && bankName(bank)) || "The bank") };
}
