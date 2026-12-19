import type { TxKind } from "../model/values";

/** One payment out, as detection needs it. */
export interface RecurringPayment {
  id: string;
  /** "YYYY-MM-DD" */
  date: string;
  /** What it cost in pounds, always positive. */
  amountMinor: number;
  originalAmountMinor: number | null;
  originalCurrency: string | null;
  /** The same for every payment to one merchant or payee. */
  payeeKey: string;
  payee: string;
  description: string;
  accountId: string;
  account: string;
  kind: TxKind;
  categorySlug: string | null;
  category: string | null;
}

export interface Price {
  amountMinor: number;
  currency: string;
}

/** What was charged, in the currency it was charged in: a dollar subscription costs the same while its pounds vary. */
export function priceOf(p: RecurringPayment): Price {
  return p.originalCurrency && p.originalCurrency !== "GBP" && p.originalAmountMinor
    ? { amountMinor: Math.abs(p.originalAmountMinor), currency: p.originalCurrency }
    : { amountMinor: p.amountMinor, currency: "GBP" };
}

/** Prices to compare with each other: as charged when every payment used one currency, otherwise in pounds. */
export function comparablePrices(payments: readonly RecurringPayment[]): Price[] {
  const prices = payments.map(priceOf);
  return new Set(prices.map((p) => p.currency)).size === 1 ? prices : payments.map((p) => ({ amountMinor: p.amountMinor, currency: "GBP" }));
}

const inFamily = (slug: string | null, family: string) => slug === family || (slug?.startsWith(`${family}.`) ?? false);

export const isSubscriptionPayment = (p: RecurringPayment) => inFamily(p.categorySlug, "subscriptions");

/** Money that leaves by arrangement, or is filed as a household bill. Its amount may change every time. */
export const isBillPayment = (p: RecurringPayment) =>
  p.kind === "direct_debit" || p.kind === "standing_order" || inFamily(p.categorySlug, "bills") || inFamily(p.categorySlug, "housing");
