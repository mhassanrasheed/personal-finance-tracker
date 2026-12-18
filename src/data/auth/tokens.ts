import { jwtVerify, SignJWT } from "jose";

/**
 * Short signed tokens (HS256 JWT) kept in httpOnly cookies. Each token has a purpose (the JWT
 * audience), so a challenge token can never be replayed as a session, or the other way round.
 * Signed with SESSION_SECRET; changing that secret signs everyone out.
 */
export type TokenPurpose = "session" | "registration-challenge" | "authentication-challenge" | "oauth-state";

const ISSUER = "finance-tracker";

export async function signToken(
  key: Uint8Array,
  purpose: TokenPurpose,
  ttlSeconds: number,
  claims: Record<string, string> = {},
): Promise<string> {
  return new SignJWT(claims)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(ISSUER)
    .setAudience(purpose)
    .setIssuedAt()
    .setExpirationTime(`${ttlSeconds}s`)
    .sign(key);
}

/** Returns the token's claims, or null if it is missing, expired, forged or for another purpose. */
export async function verifyToken(
  key: Uint8Array,
  purpose: TokenPurpose,
  token: string | undefined,
): Promise<Record<string, unknown> | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key, { issuer: ISSUER, audience: purpose, algorithms: ["HS256"] });
    return payload;
  } catch {
    return null;
  }
}
