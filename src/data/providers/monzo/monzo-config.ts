/** OAuth client settings from developers.monzo.com, read from .env. */
export interface MonzoConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

/** Returns null while MONZO_CLIENT_ID / MONZO_CLIENT_SECRET aren't set, so the UI can say so. */
export function monzoConfigFromEnv(env: Record<string, string | undefined> = process.env): MonzoConfig | null {
  const clientId = env.MONZO_CLIENT_ID?.trim();
  const clientSecret = env.MONZO_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;
  const origin = (env.APP_ORIGIN?.trim() || "http://localhost:3000").replace(/\/$/, "");
  const redirectUri = env.MONZO_REDIRECT_URI?.trim() || `${origin}/api/connect/monzo/callback`;
  return { clientId, clientSecret, redirectUri };
}
