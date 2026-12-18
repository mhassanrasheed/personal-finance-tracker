/** Data layer entry point: database access and repository implementations. */
export { createDatabase, getDb, type Database } from "./db/client";
export { DrizzleReferenceDataRepository } from "./repositories/drizzle-reference-data-repository";
export { DecryptionError, EncryptedCredentialStore, masterKeyFromEnv, MasterKeyError } from "./encryption";
