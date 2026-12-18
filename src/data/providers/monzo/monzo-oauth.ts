import { type ProviderCredentials, ReauthRequiredError } from "@/domain/ports/provider-adapter";
import { type FetchLike, postForm, ProviderHttpError } from "../http";
import type { MonzoConfig } from "./monzo-config";

export const MONZO_AUTH_URL = "https://auth.monzo.com/";
export const MONZO_TOKEN_URL = "https://api.monzo.com/oauth2/token";

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
}

/** Where to send the person to sign in to Monzo. `state` must be checked on the way back. */
export function monzoAuthorizeUrl(config: MonzoConfig, state: string): string {
  const q = new URLSearchParams({ client_id: config.clientId, redirect_uri: config.redirectUri, response_type: "code", state });
  return `${MONZO_AUTH_URL}?${q}`;
}

function toCredentials(t: TokenResponse, now: Date, authorisedAt: string): ProviderCredentials {
  return {
    accessToken: t.access_token,
    ...(t.refresh_token && { refreshToken: t.refresh_token }),
    expiresAt: new Date(now.getTime() + t.expires_in * 1000),
    // Monzo returns full history only for 5 minutes after the person approves access.
    extra: { authorisedAt },
  };
}

/** Swaps the one-time code from the callback for tokens. */
export async function exchangeMonzoCode(config: MonzoConfig, code: string, fetchFn: FetchLike = fetch, now = new Date()): Promise<ProviderCredentials> {
  const { status, body } = await postForm<TokenResponse>(fetchFn, "Monzo", MONZO_TOKEN_URL, {
    grant_type: "authorization_code",
    client_id: config.clientId,
    client_secret: config.clientSecret,
    redirect_uri: config.redirectUri,
    code,
  });
  if (status === 400 || status === 401) throw new ReauthRequiredError("Monzo did not accept the sign-in code.");
  if (!body) throw new ProviderHttpError("Monzo", status);
  return toCredentials(body, now, now.toISOString());
}

/** Monzo refresh tokens are single use: the returned credentials replace the old ones. */
export async function refreshMonzoToken(config: MonzoConfig, creds: ProviderCredentials, fetchFn: FetchLike = fetch, now = new Date()): Promise<ProviderCredentials> {
  if (!creds.refreshToken) throw new ReauthRequiredError("Monzo access has expired. Reconnect Monzo.");
  const { status, body } = await postForm<TokenResponse>(fetchFn, "Monzo", MONZO_TOKEN_URL, {
    grant_type: "refresh_token",
    client_id: config.clientId,
    client_secret: config.clientSecret,
    refresh_token: creds.refreshToken,
  });
  if (status === 400 || status === 401 || status === 403) throw new ReauthRequiredError("Monzo access has expired. Reconnect Monzo.");
  if (!body) throw new ProviderHttpError("Monzo", status);
  return toCredentials(body, now, creds.extra?.authorisedAt ?? new Date(0).toISOString());
}
