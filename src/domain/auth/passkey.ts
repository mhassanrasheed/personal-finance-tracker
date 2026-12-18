/** A WebAuthn credential (passkey) registered for the single owner of this app. */
export interface Passkey {
  /** Credential id, base64url. */
  id: string;
  /** COSE public key. Public by definition: safe to store unencrypted. */
  publicKey: Uint8Array;
  /** Signature counter reported by the authenticator; helps detect cloned keys. */
  counter: number;
  transports: string[];
  deviceType: "singleDevice" | "multiDevice";
  backedUp: boolean;
  /** Friendly label, e.g. "MacBook Touch ID". */
  name: string;
  createdAt: Date;
  lastUsedAt: Date | null;
}

export type NewPasskey = Omit<Passkey, "createdAt" | "lastUsedAt">;
