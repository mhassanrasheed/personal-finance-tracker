import "server-only";
import { type NextRequest, NextResponse } from "next/server";
import {
  BankNotListedError,
  createEnableBankingSession,
  EnableBankingClient,
  enableBankingConfigFromEnv,
  isEnableBankingBank,
  startEnableBankingAuth,
} from "@/data";
import { storeConnection } from "@/domain/connections";
import { syncConnection } from "@/domain/sync";
import { consumeOAuthState, createOAuthState, oauthStateTag, requireSession } from "@/features/auth";
import { postProcess } from "@/features/post-processing";
import { accountsDeps, adapterFor } from "./deps";

const PROVIDER = "enable-banking";
const back = (request: NextRequest, result: string, bank?: string) =>
  NextResponse.redirect(new URL(`/accounts?eb=${result}${bank ? `&bank=${bank}` : ""}`, request.url));

function config() {
  try {
    return enableBankingConfigFromEnv();
  } catch (e) {
    console.error("Enable Banking settings:", e instanceof Error ? e.message : "unreadable");
    return null;
  }
}

/** GET /api/connect/enable-banking/start?bank=barclays|amex_uk: sends the person to their bank's sign-in. */
export async function startEnableBankingConnect(request: NextRequest) {
  await requireSession();
  const bank = request.nextUrl.searchParams.get("bank") ?? "";
  const cfg = config();
  if (!cfg) return back(request, "not-configured");
  if (!isEnableBankingBank(bank)) return back(request, "failed");
  try {
    const url = await startEnableBankingAuth(new EnableBankingClient(cfg), bank, await createOAuthState(PROVIDER, bank), cfg.redirectUri);
    return NextResponse.redirect(url);
  } catch (e) {
    if (e instanceof BankNotListedError) return back(request, "not-listed", bank);
    console.error("Enable Banking start failed:", e instanceof Error ? `${e.name}: ${e.message}` : "unknown error");
    return back(request, "failed", bank);
  }
}

/** GET /api/connect/enable-banking/callback: the bank sends the person back with a one-time code. */
export async function finishEnableBankingCallback(request: NextRequest) {
  await requireSession();
  const params = request.nextUrl.searchParams;
  const state = params.get("state");
  if (!state || !(await consumeOAuthState(PROVIDER, state))) return back(request, "expired");
  const bank = oauthStateTag(state) ?? "";
  const code = params.get("code");
  const cfg = config();
  const adapter = adapterFor("enable_banking");
  if (!isEnableBankingBank(bank) || !code || !cfg || !adapter) return back(request, "cancelled", bank);
  try {
    const creds = await createEnableBankingSession(new EnableBankingClient(cfg), bank, code);
    const deps = accountsDeps();
    const id = await storeConnection({ repo: deps.repo, credentials: deps.credentials }, bank, "enable_banking", creds);
    // First sync straight away; days already covered by your CSV imports are skipped (see imported_through).
    const result = await syncConnection({ repo: deps.syncRepo, credentials: deps.credentials, adapter }, id, "initial");
    await postProcess();
    return back(request, result.status === "succeeded" || result.status === "partial" ? "connected" : "sync-failed", bank);
  } catch (e) {
    console.error("Enable Banking callback failed:", e instanceof Error ? e.name : "unknown error");
    return back(request, "failed", bank);
  }
}
