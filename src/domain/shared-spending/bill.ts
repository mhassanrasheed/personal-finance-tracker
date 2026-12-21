/** The category a bill counts under, as stored in the app. Top level, as spending totals roll up. */
export interface SpendingCategory {
  id: string;
  name: string;
  slug: string;
}

/** A Splitwise expense you are part of. */
export interface SharedBill {
  /** Splitwise's expense id. */
  id: number;
  /** "YYYY-MM-DD" */
  date: string;
  costMinor: number;
  currency: string;
  /** What you paid towards it. */
  paidMinor: number;
  /** Your share of it. */
  owedMinor: number;
  description: string;
  category: SpendingCategory | null;
}

/** A payment out of one of your accounts that could be a bill you paid for everyone. */
export interface SharedPayment {
  id: string;
  /** "YYYY-MM-DD" */
  date: string;
  /** What left the account, always positive. */
  amountMinor: number;
  currency: string;
  /** What it was in the shop's currency, always positive, when that wasn't the account's. */
  originalAmountMinor: number | null;
  originalCurrency: string | null;
  description: string;
  account: string;
}

/** What you said about a payment: it is this bill, or (null) no bill at all. */
export interface SharedLink {
  transactionId: string;
  expenseId: number | null;
}

/** Splitwise's categories, by the app category they belong in. Anything else is Shared with friends. */
const CATEGORIES: [RegExp, string][] = [
  [/^groceries$/i, "groceries"],
  [/^dining out$/i, "eating-out.restaurants"],
  [/^liquor$/i, "eating-out"],
  [/^taxi$/i, "transport.taxi"],
  [/^(gas\/fuel|fuel)$/i, "transport.fuel"],
  [/^parking$/i, "transport.parking"],
  [/^(bus\/train|plane)$/i, "transport.public"],
  [/^(car|bicycle|transportation - other)$/i, "transport"],
  [/^rent|mortgage$/i, "housing"],
  [/^insurance$/i, "bills.insurance"],
  [/^electricity|heat\/gas$/i, "bills.energy"],
  [/^water$/i, "bills.water"],
  [/^tv\/phone\/internet$/i, "bills.phone-internet"],
  [/^utilities/i, "bills"],
  [/^(household supplies|electronics|furniture|clothing|home - other|maintenance)$/i, "shopping"],
  [/^(movies|games|music|sports|entertainment - other)$/i, "entertainment"],
  [/^gifts$/i, "family-gifts"],
  [/^medical expenses$/i, "healthcare"],
  [/^(hotel|travel)$/i, "travel"],
];

export const SHARED_CATEGORY = "shared";

/** The app category for one of Splitwise's, as a slug. */
export function categoryForSplitwise(name: string | null): string {
  return CATEGORIES.find(([pattern]) => name && pattern.test(name.trim()))?.[1] ?? SHARED_CATEGORY;
}
