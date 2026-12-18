/** Data layer entry point: database access and repository implementations. */
export { createDatabase, getDb, type Database } from "./db/client";
export { DrizzleReferenceDataRepository } from "./repositories/drizzle-reference-data-repository";
export { DecryptionError, EncryptedCredentialStore, masterKeyFromEnv, MasterKeyError, parseBase64Key } from "./encryption";
export {
  DrizzlePasskeyRepository,
  signToken,
  verifyToken,
  WebAuthnService,
  webAuthnConfigFromEnv,
  type AuthenticationResponseJSON,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
  type RegistrationResponseJSON,
} from "./auth";
export { CSV_FORMATS, DrizzleImportRepository, readCsvStatement, UnsupportedStatementError } from "./importers";
export { DrizzleTransactionQueryRepository } from "./repositories/drizzle-transaction-query-repository";
export { DrizzleSyncRepository } from "./sync";
export { DrizzleConnectionRepository } from "./connections";
export {
  adapterFor,
  exchangeMonzoCode,
  type MonzoConfig,
  monzoAuthorizeUrl,
  monzoConfigFromEnv,
  ProviderHttpError,
  STARLING_SCOPES,
  StarlingAdapter,
} from "./providers";
