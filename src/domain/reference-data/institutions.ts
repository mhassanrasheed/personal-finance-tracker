import type { InstitutionKind, Integration } from "../model/values";

export interface Institution {
  /** Stable key used by connections and importers, e.g. "monzo". */
  id: string;
  name: string;
  kind: InstitutionKind;
  integration: Integration;
}

/** The providers this app supports. */
export const DEFAULT_INSTITUTIONS: readonly Institution[] = [
  { id: "monzo", name: "Monzo", kind: "bank", integration: "monzo_api" },
  { id: "starling", name: "Starling Bank", kind: "bank", integration: "starling_pat" },
  { id: "barclays", name: "Barclays", kind: "bank", integration: "enable_banking" },
  { id: "amex_uk", name: "American Express UK", kind: "card_issuer", integration: "enable_banking" },
  { id: "lemfi", name: "LemFi", kind: "remittance", integration: "manual" },
];
