import "server-only";
import {
  adapterFor,
  DrizzleConnectionRepository,
  ENABLE_BANKING_BANKS,
  enableBankingConfigFromEnv,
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

export { adapterFor, ENABLE_BANKING_BANKS, monzoConfigFromEnv };

/** Whether Enable Banking is set up in .env. A broken key path counts as not set up (logged, never shown). */
export function enableBankingReady(): boolean {
  try {
    return enableBankingConfigFromEnv() !== null;
  } catch {
    return false;
  }
}
