import "server-only";
import {
  adapterFor,
  DrizzleConnectionRepository,
  DrizzleSyncRepository,
  EncryptedCredentialStore,
  getDb,
  masterKeyFromEnv,
  monzoConfigFromEnv,
} from "@/data";

/** Wires the data-layer implementations the Accounts feature needs. */
export function accountsDeps() {
  const db = getDb();
  return {
    repo: new DrizzleConnectionRepository(db),
    syncRepo: new DrizzleSyncRepository(db),
    credentials: new EncryptedCredentialStore(db, masterKeyFromEnv()),
  };
}

export { adapterFor, monzoConfigFromEnv };
