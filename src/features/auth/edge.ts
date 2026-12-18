/**
 * Second public entry of the auth feature, for src/proxy.ts. Kept tiny on purpose: it only checks
 * a cookie's signature and expiry, without loading the database or WebAuthn code.
 */
import { parseBase64Key } from "@/data/encryption/master-key";
import { verifyToken } from "@/data/auth/tokens";

export const SESSION_COOKIE = "ft_session";

export async function hasValidSession(token: string | undefined): Promise<boolean> {
  if (!token) return false;
  const key = parseBase64Key(process.env.SESSION_SECRET, "SESSION_SECRET");
  return (await verifyToken(key, "session", token)) !== null;
}
