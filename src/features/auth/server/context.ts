import "server-only";
import { DrizzlePasskeyRepository, getDb, parseBase64Key, webAuthnConfigFromEnv, WebAuthnService } from "@/data";

/** Wires the auth feature to its data-layer implementations. Built once per server process. */
let ctx: { passkeys: DrizzlePasskeyRepository; webauthn: WebAuthnService; secure: boolean } | undefined;

export function authContext() {
  if (!ctx) {
    const config = webAuthnConfigFromEnv();
    ctx = {
      passkeys: new DrizzlePasskeyRepository(getDb()),
      webauthn: new WebAuthnService(config),
      secure: config.origin.startsWith("https://"),
    };
  }
  return ctx;
}

export function sessionKey(): Uint8Array {
  return parseBase64Key(process.env.SESSION_SECRET, "SESSION_SECRET");
}
