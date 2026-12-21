import type { TxKind } from "../model/values";

/** Categories that follow from the kind alone: these are never spending, whatever the merchant. */
export const KIND_CATEGORY: Partial<Record<TxKind, string>> = {
  savings_transfer: "savings-investments",
  internal_transfer: "transfers",
  card_repayment: "debt-repayments",
  flex_repayment: "debt-repayments",
  remittance: "international-transfers",
  income: "income",
  interest_earned: "income",
  cash_withdrawal: "cash",
  fee: "fees-interest",
  interest_charged: "fees-interest",
};

/**
 * Well-known UK merchants, matched as whole words in the description. These run after your own
 * rules and before the bank's category, because they're usually more specific (coffee vs eating out).
 */
export const BUILT_IN_MERCHANTS: readonly { pattern: RegExp; slug: string }[] = [
  { pattern: /\b(tesco|sainsbury'?s?|asda|lidl|aldi|morrisons|waitrose|co-?op food|iceland|m&s food|ocado)\b/i, slug: "groceries" },
  { pattern: /\b(deliveroo|just eat|uber \*?eats|ubereats)\b/i, slug: "eating-out.takeaway" },
  { pattern: /\b(costa|starbucks|pret|caffe nero|greggs)\b/i, slug: "eating-out.coffee" },
  { pattern: /\b(mcdonald'?s|nando'?s|kfc|burger king|wagamama|pizza express|subway)\b/i, slug: "eating-out.restaurants" },
  { pattern: /\b(tfl|trainline|national rail|lner|avanti|gwr|southern railway|stagecoach|first bus)\b/i, slug: "transport.public" },
  { pattern: /\b(uber|bolt|addison lee|free now)\b/i, slug: "transport.taxi" },
  { pattern: /\b(shell|esso|texaco|bp)\b/i, slug: "transport.fuel" },
  { pattern: /\b(ringgo|paybyphone|ncp)\b/i, slug: "transport.parking" },
  { pattern: /\b(netflix|spotify|disney\+?|apple\.com\/bill|youtube premium|amazon prime|now tv|audible|icloud)\b/i, slug: "subscriptions" },
  { pattern: /\b(amazon|amzn|argos|ikea|primark|john lewis|ebay|currys)\b/i, slug: "shopping" },
  { pattern: /\b(boots|superdrug)\b/i, slug: "healthcare" },
  { pattern: /\b(ee|vodafone|three|o2|giffgaff|virgin media|bt group|sky digital|plusnet)\b/i, slug: "bills.phone-internet" },
  { pattern: /\b(british gas|octopus energy|edf|e\.on|ovo|scottish power)\b/i, slug: "bills.energy" },
  { pattern: /\b(thames water|anglian water|severn trent|united utilities)\b/i, slug: "bills.water" },
  { pattern: /\bcouncil tax\b/i, slug: "bills.council-tax" },
  { pattern: /\b(ryanair|easyjet|british airways|emirates|qatar airways|airbnb|booking\.com|expedia)\b/i, slug: "travel" },
];

/**
 * Investment platforms, matched as whole words in the description or payee. Money paid to one is investing,
 * money back from one is taken out of investments: neither is spending or income.
 */
export const INVESTMENT_PLATFORMS: RegExp =
  /\b(trading ?212|vanguard|freetrade|hargreaves lansdown|aj ?bell|investengine|moneybox|nutmeg|chip financial|getchip|plum fintech|withplum|interactive brokers|etoro|wealthify|lightyear)\b/i;

export const INVESTING = "savings-investments.investing";
export const INVESTMENT_WITHDRAWN = "savings-investments.withdrawn";

/** True when a payment or payee names an investment platform. */
export const isInvestmentPlatform = (text: string) => INVESTMENT_PLATFORMS.test(text);

/**
 * Monzo and Starling category codes (compared lower-cased) mapped to ours. Codes that say too little
 * (Monzo "general", Starling "PAYMENTS") or that the kind already covers (income, savings) are left out.
 */
export const PROVIDER_CATEGORY: Record<string, string> = {
  groceries: "groceries",
  eating_out: "eating-out",
  transport: "transport",
  shopping: "shopping",
  bills: "bills",
  bills_and_services: "bills",
  entertainment: "entertainment",
  lifestyle: "entertainment",
  gambling: "entertainment",
  holidays: "travel",
  travel: "travel",
  personal_care: "personal-care",
  medical: "healthcare",
  family: "family-gifts",
  gifts: "family-gifts",
  charity: "charity",
  home: "housing",
  fuel: "transport.fuel",
  cash: "cash",
};
