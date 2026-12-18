import {
  type AuthenticationResponseJSON,
  generateAuthenticationOptions,
  generateRegistrationOptions,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
  type RegistrationResponseJSON,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import type { NewPasskey, Passkey } from "@/domain/auth";

export type {
  AuthenticationResponseJSON,
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
  RegistrationResponseJSON,
};

export interface WebAuthnConfig {
  /** Full origin the browser sees, e.g. http://localhost:3000. */
  origin: string;
  /** Relying party id: the origin's host name, e.g. localhost. */
  rpId: string;
  rpName: string;
}

export function webAuthnConfigFromEnv(env: NodeJS.ProcessEnv = process.env): WebAuthnConfig {
  const origin = (env.APP_ORIGIN ?? "http://localhost:3000").replace(/\/+$/, "");
  return { origin, rpId: new URL(origin).hostname, rpName: "Finance Tracker" };
}

/** Thin wrapper around SimpleWebAuthn so the rest of the app never touches its API directly. */
export class WebAuthnService {
  constructor(private readonly config: WebAuthnConfig) {}

  registrationOptions(existing: Passkey[]): Promise<PublicKeyCredentialCreationOptionsJSON> {
    return generateRegistrationOptions({
      rpName: this.config.rpName,
      rpID: this.config.rpId,
      userName: "owner",
      userDisplayName: "Owner",
      attestationType: "none",
      excludeCredentials: existing.map((p) => ({ id: p.id, transports: p.transports })),
      authenticatorSelection: { residentKey: "required", userVerification: "required" },
    });
  }

  /** Returns the new passkey, or null if the browser's response does not check out. */
  async verifyRegistration(
    response: RegistrationResponseJSON,
    expectedChallenge: string,
    name: string,
  ): Promise<NewPasskey | null> {
    try {
      const result = await verifyRegistrationResponse({
        response,
        expectedChallenge,
        expectedOrigin: this.config.origin,
        expectedRPID: this.config.rpId,
        requireUserVerification: true,
      });
      if (!result.verified) return null;
      const info = result.registrationInfo;
      return {
        id: info.credential.id,
        publicKey: info.credential.publicKey,
        counter: info.credential.counter,
        transports: info.credential.transports ?? [],
        deviceType: info.credentialDeviceType,
        backedUp: info.credentialBackedUp,
        name,
      };
    } catch {
      return null;
    }
  }

  authenticationOptions(): Promise<PublicKeyCredentialRequestOptionsJSON> {
    // No allowCredentials: the browser offers the discoverable passkeys it has for this site.
    return generateAuthenticationOptions({ rpID: this.config.rpId, userVerification: "required" });
  }

  /** Returns the new signature counter, or null if the response does not check out. */
  async verifyAuthentication(
    response: AuthenticationResponseJSON,
    expectedChallenge: string,
    passkey: Passkey,
  ): Promise<number | null> {
    try {
      const result = await verifyAuthenticationResponse({
        response,
        expectedChallenge,
        expectedOrigin: this.config.origin,
        expectedRPID: this.config.rpId,
        credential: { id: passkey.id, publicKey: new Uint8Array(passkey.publicKey), counter: passkey.counter, transports: passkey.transports },
        requireUserVerification: true,
      });
      return result.verified ? result.authenticationInfo.newCounter : null;
    } catch {
      return null;
    }
  }
}
