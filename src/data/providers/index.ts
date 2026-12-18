import type { Integration, ProviderAdapter } from "@/domain/ports/provider-adapter";
import { StarlingAdapter } from "./starling";

export { ProviderHttpError } from "./http";
export { STARLING_SCOPES, StarlingAdapter } from "./starling";

/** A fresh adapter for one sync or connection check, or null if the integration isn't live yet. */
export function adapterFor(integration: Integration | (string & {})): ProviderAdapter | null {
  switch (integration) {
    case "starling_pat":
      return new StarlingAdapter();
    default:
      return null;
  }
}
