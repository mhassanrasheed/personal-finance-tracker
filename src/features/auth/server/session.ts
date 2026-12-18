import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { signToken, verifyToken } from "@/data";
import { SESSION_TTL_SECONDS } from "@/domain/auth";
import { SESSION_COOKIE } from "../edge";
import { authContext, sessionKey } from "./context";

const cookieOptions = (maxAge: number) => ({
  httpOnly: true,
  sameSite: "lax" as const,
  secure: authContext().secure,
  path: "/",
  maxAge,
});

export async function isSignedIn(): Promise<boolean> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return (await verifyToken(sessionKey(), "session", token)) !== null;
}

export async function startSession(): Promise<void> {
  const token = await signToken(sessionKey(), "session", SESSION_TTL_SECONDS, { sub: "owner" });
  (await cookies()).set(SESSION_COOKIE, token, cookieOptions(SESSION_TTL_SECONDS));
}

export async function endSession(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
}

/**
 * Call at the top of any protected server code. The proxy already redirects signed-out visitors,
 * but checking again where data is read means a routing mistake can never expose data.
 */
export async function requireSession(): Promise<void> {
  if (!(await isSignedIn())) redirect("/login");
}
