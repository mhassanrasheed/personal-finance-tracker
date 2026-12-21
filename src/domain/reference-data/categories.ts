/** Default category tree. Slugs are stable keys (rules and AI review files refer to them). */
export interface CategoryNode {
  slug: string;
  name: string;
  isSpending: boolean;
  children?: { slug: string; name: string }[];
}

export const DEFAULT_CATEGORIES: readonly CategoryNode[] = [
  { slug: "groceries", name: "Groceries", isSpending: true },
  {
    slug: "eating-out",
    name: "Restaurants and takeaways",
    isSpending: true,
    children: [
      { slug: "eating-out.restaurants", name: "Restaurants" },
      { slug: "eating-out.takeaway", name: "Takeaway and delivery" },
      { slug: "eating-out.coffee", name: "Coffee and snacks" },
    ],
  },
  {
    slug: "transport",
    name: "Transport and fuel",
    isSpending: true,
    children: [
      { slug: "transport.public", name: "Public transport" },
      { slug: "transport.fuel", name: "Fuel" },
      { slug: "transport.taxi", name: "Taxis and ride-hailing" },
      { slug: "transport.parking", name: "Parking and tolls" },
    ],
  },
  { slug: "shopping", name: "Shopping", isSpending: true },
  {
    slug: "bills",
    name: "Bills and utilities",
    isSpending: true,
    children: [
      { slug: "bills.energy", name: "Energy" },
      { slug: "bills.water", name: "Water" },
      { slug: "bills.phone-internet", name: "Phone and internet" },
      { slug: "bills.council-tax", name: "Council tax" },
      { slug: "bills.insurance", name: "Insurance" },
    ],
  },
  { slug: "housing", name: "Rent and housing", isSpending: true },
  { slug: "subscriptions", name: "Subscriptions", isSpending: true },
  { slug: "entertainment", name: "Entertainment", isSpending: true },
  { slug: "travel", name: "Travel", isSpending: true },
  { slug: "healthcare", name: "Healthcare", isSpending: true },
  { slug: "personal-care", name: "Personal care", isSpending: true },
  { slug: "family-gifts", name: "Family and gifts", isSpending: true },
  { slug: "charity", name: "Charity and donations", isSpending: true },
  { slug: "fees-interest", name: "Fees and interest", isSpending: true },
  { slug: "cash", name: "Cash", isSpending: true },
  { slug: "shared", name: "Shared with friends", isSpending: true },
  { slug: "other", name: "Other", isSpending: true },
  // Not spending: excluded from expenditure totals.
  {
    slug: "international-transfers",
    name: "International transfers",
    isSpending: false,
    children: [
      { slug: "international-transfers.home", name: "Home expenses" },
      { slug: "international-transfers.investment", name: "Investment" },
      { slug: "international-transfers.friends", name: "Friends" },
      { slug: "international-transfers.loans", name: "Loans" },
      { slug: "international-transfers.gifts", name: "Gifts" },
      { slug: "international-transfers.charity", name: "Charity" },
    ],
  },
  {
    slug: "loans",
    name: "Loans",
    isSpending: false,
    children: [
      { slug: "loans.lent", name: "Money you lent" },
      { slug: "loans.paid-back-to-you", name: "Paid back to you" },
      { slug: "loans.borrowed", name: "Money you borrowed" },
      { slug: "loans.repaying", name: "Paying back a loan" },
    ],
  },
  {
    slug: "savings-investments",
    name: "Savings and investments",
    isSpending: false,
    children: [
      { slug: "savings-investments.investing", name: "Investing" },
      { slug: "savings-investments.withdrawn", name: "Taken out of investments" },
    ],
  },
  { slug: "transfers", name: "Transfers between my accounts", isSpending: false },
  { slug: "debt-repayments", name: "Credit card and Flex repayments", isSpending: false },
  { slug: "income", name: "Income", isSpending: false, children: [{ slug: "income.salary", name: "Salary" }] },
];

/** Number of categories in a tree, parents and children together. */
export function countCategories(tree: readonly CategoryNode[]): number {
  return tree.reduce((n, c) => n + 1 + (c.children?.length ?? 0), 0);
}
