import { type NextRequest, NextResponse } from "next/server";
import { hasValidSession, SESSION_COOKIE } from "@/features/auth/edge";

/**
 * First line of defence: send signed-out visitors to /login before any page runs.
 * Pages still check the session themselves (see requireSession), so this is not the only guard.
 */
export async function proxy(request: NextRequest) {
  if (await hasValidSession(request.cookies.get(SESSION_COOKIE)?.value)) return NextResponse.next();
  const url = new URL("/login", request.url);
  const path = request.nextUrl.pathname + request.nextUrl.search;
  if (path !== "/") url.searchParams.set("next", path);
  return NextResponse.redirect(url);
}

export const config = {
  // Everything except the sign-in page and Next.js static assets.
  matcher: ["/((?!login|_next/static|_next/image|favicon.ico).*)"],
};
