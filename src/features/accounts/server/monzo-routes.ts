import "server-only";
import { type NextRequest, NextResponse } from "next/server";
import { exchangeMonzoCode, monzoAuthorizeUrl } from "@/data";
import { storeConnection } from "@/domain/connections";
import { consumeOAuthState, createOAuthState, requireSession } from "@/features/auth";
import { accountsDeps, monzoConfigFromEnv } from "./deps";

const back = (request: NextRequest, result: string) => NextResponse.redirect(new URL(`/accounts?monzo=${result}`, request.url));

/** GET /api/connect/monzo/start: sends the person to Monzo to sign in. */
export async function startMonzoConnect(request: NextRequest) {
  await requireSession();
  const config = monzoConfigFromEnv();
  if (!config) return back(request, "not-configured");
  return NextResponse.redirect(monzoAuthorizeUrl(config, await createOAuthState("monzo")));
}

/** GET /api/connect/monzo/callback: Monzo sends the person back here with a one-time code. */
export async function finishMonzoCallback(request: NextRequest) {
  await requireSession();
  const params = request.nextUrl.searchParams;
  if (!(await consumeOAuthState("monzo", params.get("state")))) return back(request, "expired");
  const code = params.get("code");
  const config = monzoConfigFromEnv();
  if (!code || !config) return back(request, "cancelled");
  try {
    const creds = await exchangeMonzoCode(config, code);
    const { repo, credentials } = accountsDeps();
    await storeConnection({ repo, credentials }, "monzo", "monzo_api", creds);
    return back(request, "approve");
  } catch (e) {
    console.error("Monzo sign-in failed:", e instanceof Error ? e.name : "unknown error");
    return back(request, "failed");
  }
}
