/** How long a sign-in lasts before the passkey is needed again. */
export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;

/** How long a WebAuthn challenge is valid between "start" and "finish". */
export const CHALLENGE_TTL_SECONDS = 5 * 60;

/**
 * Who may add a passkey. The very first one can be added by whoever opens the app (it only
 * listens on this computer); after that, only a signed-in user can add more.
 */
export function canRegisterPasskey(state: { existingPasskeys: number; signedIn: boolean }): boolean {
  return state.signedIn || state.existingPasskeys === 0;
}

const MAX_NAME_LENGTH = 60;

/** Normalise the label the user gives a passkey. */
export function passkeyName(input: string | undefined, fallback = "Passkey"): string {
  const cleaned = (input ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_NAME_LENGTH);
  return cleaned || fallback;
}

/**
 * Only allow redirects back into this app after sign-in, never to another site
 * (protects against open-redirect tricks like "//evil.example" or "https://...").
 */
export function safeReturnPath(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return "/";
  if (next === "/login" || next.startsWith("/login?") || next.startsWith("/login/")) return "/";
  return next;
}

/**
 * Passkeys are bound to one hostname, so the app must always be opened on the
 * host in APP_ORIGIN (127.0.0.1 and localhost count as different sites, and an
 * IP address can't hold a passkey at all). Returns the URL to redirect to, or
 * null when the request is already on the right origin.
 */
export function canonicalOriginRedirect(requestUrl: string, appOrigin: string): string | null {
  const current = new URL(requestUrl);
  const canonical = new URL(appOrigin);
  if (current.host === canonical.host && current.protocol === canonical.protocol) return null;
  return new URL(current.pathname + current.search, canonical).toString();
}
