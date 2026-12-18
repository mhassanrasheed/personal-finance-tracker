import "server-only";
import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { signToken, verifyToken } from "@/data";
import { authContext, sessionKey } from "./context";

const STATE_COOKIE = "ft_oauth";
const STATE_TTL_SECONDS = 10 * 60;

/**
 * Creates the unguessable `state` for a bank sign-in and remembers it in a short-lived signed cookie.
 * The bank sends it back on the callback; a mismatch means the request didn't start here (CSRF).
 */
export async function createOAuthState(provider: string): Promise<string> {
  const state = randomBytes(24).toString("base64url");
  const token = await signToken(sessionKey(), "oauth-state", STATE_TTL_SECONDS, { state, provider });
  (await cookies()).set(STATE_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: authContext().secure,
    path: "/api/connect",
    maxAge: STATE_TTL_SECONDS,
  });
  return state;
}

/** True only if `state` matches the one issued for this provider. Each state works once. */
export async function consumeOAuthState(provider: string, state: string | null): Promise<boolean> {
  const jar = await cookies();
  const claims = await verifyToken(sessionKey(), "oauth-state", jar.get(STATE_COOKIE)?.value);
  jar.delete({ name: STATE_COOKIE, path: "/api/connect" });
  return Boolean(state) && claims?.provider === provider && claims?.state === state;
}
