import type { CredentialStore } from "../ports/credential-store";
import { type ProviderAdapter, type ProviderCredentials, ReauthRequiredError } from "../ports/provider-adapter";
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

  const existing = await deps.repo.findByInstitution(institutionId, deps.adapter.integration);
  const secretRef = await deps.credentials.save(creds);
  if (existing) {
    const oldRef = existing.secretRef;
    await deps.repo.reconnect(existing.id, secretRef);
    if (oldRef && oldRef !== secretRef) await deps.credentials.remove(oldRef);
    return existing.id;
  }
  return deps.repo.create(institutionId, deps.adapter.integration, secretRef);
}

/** Stops syncing a connection and deletes its stored token. Its history stays. */
export async function disconnect(
  deps: { repo: ConnectionRepository; credentials: CredentialStore },
  connectionId: string,
): Promise<void> {
  const { secretRef } = await deps.repo.disconnect(connectionId);
  if (secretRef) await deps.credentials.remove(secretRef);
}
