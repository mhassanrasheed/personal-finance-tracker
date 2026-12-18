import type { Integration, ProviderAdapter } from "@/domain/ports/provider-adapter";
import { MonzoAdapter, monzoConfigFromEnv } from "./monzo";
import { StarlingAdapter } from "./starling";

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
    default:
      return null;
  }
}
