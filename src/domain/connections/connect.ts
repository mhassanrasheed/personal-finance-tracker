import type { CredentialStore } from "../ports/credential-store";
import { type Integration, type ProviderAdapter, type ProviderCredentials, ReauthRequiredError } from "../ports/provider-adapter";
import type { ConnectionRepository } from "./repository";

export class ConnectionRejectedError extends Error {
  override name = "ConnectionRejectedError";
}

/**
 * Connects a bank with credentials the person supplied (e.g. a Starling personal access token).
 * The token is checked against the bank first, so a mistyped or under-scoped token is never stored.
 * Connecting the same bank again replaces the old token rather than creating a second connection.
 */
export async function connectWithCredentials(
  deps: { repo: ConnectionRepository; credentials: CredentialStore; adapter: ProviderAdapter },
  institutionId: string,
  creds: ProviderCredentials,
): Promise<string> {
  try {
    const accounts = await deps.adapter.listAccounts(creds);
    if (accounts.length === 0) throw new ConnectionRejectedError("The bank returned no accounts for this token.");
  } catch (e) {
    if (e instanceof ReauthRequiredError) throw new ConnectionRejectedError(e.message);
    throw e;
  }

  return storeConnection(deps, institutionId, deps.adapter.integration, creds);
}

/**
 * Saves credentials for a bank and returns its connection id, without checking them first.
 * Used after an OAuth sign-in, where the bank (e.g. Monzo) only grants access once the person
 * approves it in their banking app. Connecting the same bank again replaces the old token.
 */
export async function storeConnection(
  deps: { repo: ConnectionRepository; credentials: CredentialStore },
  institutionId: string,
  integration: Integration,
  creds: ProviderCredentials,
): Promise<string> {
  const existing = await deps.repo.findByInstitution(institutionId, integration);
  const secretRef = await deps.credentials.save(creds);
  if (existing) {
    const oldRef = existing.secretRef;
    await deps.repo.reconnect(existing.id, secretRef);
    if (oldRef && oldRef !== secretRef) await deps.credentials.remove(oldRef);
    return existing.id;
  }
  return deps.repo.create(institutionId, integration, secretRef);
}

/**
 * Whether the bank accepts the stored credentials yet. "waiting" means the person still has to
 * approve access in their banking app; nothing is recorded, so they can simply try again.
 */
export async function checkAccess(
  deps: { credentials: CredentialStore; adapter: ProviderAdapter },
  secretRef: string,
): Promise<"ready" | "waiting"> {
  const creds = await deps.credentials.read(secretRef);
  if (!creds) return "waiting";
  try {
    await deps.adapter.listAccounts(creds);
    return "ready";
  } catch (e) {
    if (e instanceof ReauthRequiredError) return "waiting";
    throw e;
  }
}

/** Stops syncing a connection and deletes its stored token. Its history stays. */
export async function disconnect(
  deps: { repo: ConnectionRepository; credentials: CredentialStore },
  connectionId: string,
): Promise<void> {
  const { secretRef } = await deps.repo.disconnect(connectionId);
  if (secretRef) await deps.credentials.remove(secretRef);
}
