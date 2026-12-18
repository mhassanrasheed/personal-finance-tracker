import { RateLimitedError, ReauthRequiredError } from "@/domain/ports/provider-adapter";

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

/** A provider answered with an unexpected HTTP status. The message never includes tokens or bodies. */
export class ProviderHttpError extends Error {
  override name = "ProviderHttpError";
  constructor(
    readonly provider: string,
    readonly status: number,
  ) {
    super(`${provider} answered HTTP ${status}.`);
  }
}

/** GET a JSON resource with a bearer token, mapping auth and rate-limit answers to domain errors. */
export async function getJson<T>(
  fetchFn: FetchLike,
  provider: string,
  url: string,
  token: string,
  now: () => Date = () => new Date(),
): Promise<T> {
  const res = await fetchFn(url, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" } });
  if (res.status === 401) throw new ReauthRequiredError(`${provider} did not accept the token.`);
  if (res.status === 403) throw new ReauthRequiredError(`${provider} says the token is missing a permission.`);
  if (res.status === 429) {
    const seconds = Number(res.headers.get("retry-after"));
    const wait = Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 60_000;
    throw new RateLimitedError(`${provider} rate limit reached.`, new Date(now().getTime() + wait));
  }
  if (!res.ok) throw new ProviderHttpError(provider, res.status);
  return (await res.json()) as T;
}

/** POST a form and read JSON back. Used for OAuth token endpoints; bodies are never echoed in errors. */
export async function postForm<T>(fetchFn: FetchLike, provider: string, url: string, form: Record<string, string>): Promise<{ status: number; body: T | null }> {
  const res = await fetchFn(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams(form).toString(),
  });
  if (res.status === 429) throw new RateLimitedError(`${provider} rate limit reached.`, new Date(Date.now() + 60_000));
  const body = res.ok ? ((await res.json()) as T) : null;
  return { status: res.status, body };
}
