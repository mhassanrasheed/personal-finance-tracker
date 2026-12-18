import { createPrivateKey } from "node:crypto";
import { SignJWT } from "jose";
import { RateLimitedError, ReauthRequiredError } from "@/domain/ports/provider-adapter";
import { type FetchLike, ProviderHttpError } from "../http";
import type { EnableBankingConfig } from "./config";

export const ENABLE_BANKING_API = "https://api.enablebanking.com";

/** Every API call is authorised with a short-lived JWT signed by the application's private key. */
export async function applicationJwt(config: EnableBankingConfig, now = new Date()): Promise<string> {
  const iat = Math.floor(now.getTime() / 1000);
  return new SignJWT({})
    .setProtectedHeader({ typ: "JWT", alg: "RS256", kid: config.appId })
    .setIssuer("enablebanking.com")
    .setAudience("api.enablebanking.com")
    .setIssuedAt(iat)
    .setExpirationTime(iat + 3600)
    .sign(createPrivateKey(config.privateKeyPem));
}

/** Thin JSON client. Error messages carry only the status, never response bodies or tokens. */
export class EnableBankingClient {
  constructor(
    private readonly config: EnableBankingConfig,
    private readonly fetchFn: FetchLike = fetch,
    private readonly base = ENABLE_BANKING_API,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async request<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
    const res = await this.fetchFn(`${this.base}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${await applicationJwt(this.config, this.now())}`,
        Accept: "application/json",
        ...(body !== undefined && { "Content-Type": "application/json" }),
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    if (res.status === 401 || res.status === 403) {
      throw new ReauthRequiredError(`Enable Banking refused access (${res.status}${await errorCode(res)}).`);
    }
    if (res.status === 429) {
      // Banks allow about 4 unattended refreshes a day; Enable Banking reports going over as 429.
      const seconds = Number(res.headers.get("retry-after"));
      const wait = Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 6 * 60 * 60 * 1000;
      throw new RateLimitedError("Enable Banking rate limit reached.", new Date(this.now().getTime() + wait));
    }
    if (!res.ok) throw new ProviderHttpError("Enable Banking", res.status);
    return (await res.json()) as T;
  }
}

/** Enable Banking's own error code and message (about the app, never about the person), for diagnosing refusals. */
async function errorCode(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { code?: unknown; error?: unknown; message?: unknown };
    const parts = [body.error, body.code, body.message].filter((v) => typeof v === "string" || typeof v === "number");
    return parts.length ? `: ${parts.join(" ").slice(0, 200)}` : "";
  } catch {
    return "";
  }
}
