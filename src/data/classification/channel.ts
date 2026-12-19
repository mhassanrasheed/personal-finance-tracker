import type { Channel } from "@/domain/classification";
import type { Integration } from "@/domain/model/values";

const MONZO_SCHEMES: Record<string, Channel> = {
  mastercard: "card",
  uk_retail_pot: "own_savings",
  payport_faster_payments: "bank_transfer",
  p2p_payment: "bank_transfer",
  monzo_to_monzo: "bank_transfer",
  "international-payments": "bank_transfer",
  bacs: "direct_debit",
  monzo_flex: "flex",
  topup: "top_up",
};

const STARLING_SOURCES: Record<string, Channel> = {
  MASTER_CARD: "card",
  MASTERCARD: "card",
  DIRECT_DEBIT: "direct_debit",
  STANDING_ORDER: "standing_order",
  FASTER_PAYMENTS_OUT: "bank_transfer",
  FASTER_PAYMENTS_IN: "bank_transfer",
  ON_US_PAY_ME: "bank_transfer",
  INTERNAL_TRANSFER: "own_savings",
  CASH_WITHDRAWAL: "cash_machine",
};

/** Monzo CSV "Type", Starling CSV "Type" and Barclays CSV "Subcategory" values, lower-cased. */
const CSV_TYPES: Record<string, Channel> = {
  "card payment": "card",
  card: "card",
  "card purchase": "card",
  "contactless payment": "card",
  "pot transfer": "own_savings",
  "faster payment": "bank_transfer",
  "funds transfer": "bank_transfer",
  "monzo-to-monzo": "bank_transfer",
  "direct debit": "direct_debit",
  "standing order": "standing_order",
  "counter credit": "bank_credit",
  "credit payment": "bank_credit",
  "bacs (direct credit)": "bank_credit",
  flex: "flex",
  "cash machine": "cash_machine",
  "cash withdrawal": "cash_machine",
  "account transfer": "own_savings",
};

/**
 * Reads how money moved from the provider's own type codes in the stored raw payload.
 * Only codes are read here; descriptions are left to the domain rules.
 */
export function channelOf(integration: Integration, payload: unknown, providerCategory: string | null): Channel | null {
  const p = (payload && typeof payload === "object" ? payload : {}) as Record<string, unknown>;
  const str = (k: string) => (typeof p[k] === "string" ? (p[k] as string) : undefined);
  if (integration === "monzo_api") {
    if (p.metadata && typeof p.metadata === "object" && "pot_id" in p.metadata) return "own_savings";
    const scheme = str("scheme");
    if (scheme === "mastercard" && str("category") === "cash") return "cash_machine";
    if (scheme && MONZO_SCHEMES[scheme]) return MONZO_SCHEMES[scheme];
  }
  if (integration === "starling_pat") {
    const source = str("source");
    if (source && STARLING_SOURCES[source]) return STARLING_SOURCES[source];
  }
  // CSV rows (also kept on accounts a live connection later took over).
  const type = str("Type") ?? str("Subcategory") ?? (integration === "file_import" ? providerCategory : null) ?? undefined;
  return (type && CSV_TYPES[type.trim().toLowerCase()]) || null;
}
