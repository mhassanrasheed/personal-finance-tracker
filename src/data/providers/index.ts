import type { Integration, ProviderAdapter } from "@/domain/ports/provider-adapter";
import { EnableBankingAdapter, enableBankingConfigFromEnv } from "./enable-banking";
import { MonzoAdapter, monzoConfigFromEnv } from "./monzo";
import { StarlingAdapter } from "./starling";

export {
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
} from "./enable-banking";
export { ProviderHttpError } from "./http";
export { exchangeMonzoCode, type MonzoConfig, monzoAuthorizeUrl, monzoConfigFromEnv } from "./monzo";
export { STARLING_SCOPES, StarlingAdapter } from "./starling";

/** A fresh adapter for one sync or connection check, or null if the integration isn't live (or configured) yet. */
export function adapterFor(integration: Integration | (string & {})): ProviderAdapter | null {
  switch (integration) {
    case "starling_pat":
      return new StarlingAdapter();
    case "monzo_api": {
      const config = monzoConfigFromEnv();
      return config ? new MonzoAdapter(config) : null;
    }
    case "enable_banking": {
      const config = enableBankingConfigFromEnv();
      return config ? new EnableBankingAdapter(config) : null;
    }
    default:
      return null;
  }
}
