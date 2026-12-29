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
export { CSV_FORMATS, DrizzleImportRepository, readCsvStatement, readLemfiStatement, UnsupportedStatementError } from "./importers";
export { DrizzleTransactionQueryRepository } from "./repositories/drizzle-transaction-query-repository";
export { DrizzleSyncRepository } from "./sync";
export { DrizzleConnectionRepository } from "./connections";
export {
  adapterFor,
  BankNotListedError,
  createEnableBankingSession,
  ENABLE_BANKING_BANKS,
  type EnableBankingBank,
  EnableBankingClient,
  type EnableBankingConfig,
  enableBankingConfigFromEnv,
  EnableBankingConfigError,
  isEnableBankingBank,
  startEnableBankingAuth,
  exchangeMonzoCode,
  type MonzoConfig,
  monzoAuthorizeUrl,
  monzoConfigFromEnv,
  ProviderHttpError,
  STARLING_SCOPES,
  StarlingAdapter,
} from "./providers";
export { DrizzleScheduleRepository } from "./scheduling";
export { channelOf, DrizzleClassificationRepository } from "./classification";
export { DrizzleManualTransferRepository, DrizzleTransferRepository } from "./transfers";
export { DrizzleCategorisationRepository, DrizzleRuleRepository } from "./categorisation";
export { DrizzleCategoryRepository } from "./categories";
export { DrizzleAiReviewRepository, DrizzleReviewRepository } from "./review";
export { DrizzleTripRepository } from "./trips";
export { DrizzleLemfiImportRepository, DrizzleRemittanceRepository } from "./remittances";
export { DrizzleDashboardRepository } from "./dashboard";
export { DrizzlePotRepository } from "./pots";
export { DrizzleBudgetRepository } from "./budgets";
export { DrizzleLoanRepository, DrizzleSettleUpRepository } from "./loans";
export { DrizzleSplitwiseRepository } from "./splitwise";
export { DrizzleRecurringRepository } from "./recurring";
export { DrizzleSharedSpendingRepository } from "./shared-spending";
export { DrizzleCardRepository } from "./cards";
export { DrizzleNetWorthRepository } from "./net-worth";
export { DrizzleSafeToSpendRepository } from "./safe-to-spend";
