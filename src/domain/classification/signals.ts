import type { AccountType, Integration } from "../model/values";

/**
 * How the money moved, worked out by the data layer from each provider's own type codes
 * (Monzo `scheme`, Starling `source`, Barclays `Subcategory`). Null when the source has none (Amex CSV).
 */
export const CHANNELS = [
  "card",
  "cash_machine",
  "direct_debit",
  "standing_order",
  "bank_transfer", // Faster Payments, Monzo payments to contacts, international
  "bank_credit", // BACS / counter credits coming in
  "own_savings", // Monzo pots, Starling spaces
  "flex", // Monzo Flex plan movements
  "top_up",
] as const;
export type Channel = (typeof CHANNELS)[number];

/** Everything the kind classifier looks at. No ids or dates: the rule depends only on these. */
export interface KindSignals {
  amountMinor: number;
  integration: Integration;
  institutionId: string;
  accountType: AccountType;
  isLiability: boolean;
  channel: Channel | null;
  /** The provider's own category code (Monzo category, Starling spending category, Barclays subcategory). */
  providerCategory: string | null;
  description: string;
  counterparty: string | null;
}
