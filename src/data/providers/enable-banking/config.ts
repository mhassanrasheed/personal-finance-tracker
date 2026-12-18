import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/** Application settings from the Enable Banking Control Panel, read from .env. */
export interface EnableBankingConfig {
  appId: string;
  /** PEM private key generated for the application. Never logged or sent anywhere. */
  privateKeyPem: string;
  redirectUri: string;
}

export class EnableBankingConfigError extends Error {
  override name = "EnableBankingConfigError";
}

/** Returns null until ENABLE_BANKING_APP_ID and the key path are set. Errors never include the key. */
export function enableBankingConfigFromEnv(env: Record<string, string | undefined> = process.env): EnableBankingConfig | null {
  const appId = env.ENABLE_BANKING_APP_ID?.trim();
  const keyPath = env.ENABLE_BANKING_PRIVATE_KEY_PATH?.trim();
  if (!appId || !keyPath) return null;
  let privateKeyPem: string;
  try {
    privateKeyPem = readFileSync(resolve(keyPath), "utf8");
  } catch {
    throw new EnableBankingConfigError("ENABLE_BANKING_PRIVATE_KEY_PATH doesn't point to a readable .pem file.");
  }
  if (!privateKeyPem.includes("PRIVATE KEY")) throw new EnableBankingConfigError("The Enable Banking key file isn't a PEM private key.");
  const origin = (env.APP_ORIGIN?.trim() || "http://localhost:3000").replace(/\/$/, "");
  return { appId, privateKeyPem, redirectUri: env.ENABLE_BANKING_REDIRECT_URI?.trim() || `${origin}/api/connect/enable-banking/callback` };
}
