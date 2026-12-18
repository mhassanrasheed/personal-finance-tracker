import type { ProviderCredentials } from "./provider-adapter";

/** Opaque handle to stored credentials. Safe to keep in the database and in logs. */
export type CredentialRef = string;

/**
 * Port: where provider tokens are kept. The data layer implements it with encryption at rest,
 * so the rest of the app only ever holds a reference, and sees the token only while syncing.
 */
export interface CredentialStore {
  save(credentials: ProviderCredentials): Promise<CredentialRef>;
  /** Returns null if the reference no longer exists. Throws if the data was tampered with. */
  read(ref: CredentialRef): Promise<ProviderCredentials | null>;
  /** Replace in place, e.g. after a token refresh. Throws if the reference does not exist. */
  replace(ref: CredentialRef, credentials: ProviderCredentials): Promise<void>;
  remove(ref: CredentialRef): Promise<void>;
}
