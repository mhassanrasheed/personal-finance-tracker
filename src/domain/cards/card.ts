import type { TxKind } from "../model/values";

/** A credit card or Flex account: its balance is money you owe. */
export interface CardAccount {
  id: string;
  name: string;
  /** The bank's name, e.g. "American Express". */
  institution: string;
  type: "credit_card" | "flex";
  currency: string;
}

/** A transaction on a card, as the card sees it: charges are negative, repayments and refunds positive. */
export interface CardTransaction {
  accountId: string;
  /** "YYYY-MM-DD" */
  date: string;
  amountMinor: number;
  kind: TxKind;
}

/** What you owed on a card at the end of a day, from the bank or from a statement you entered. */
export interface KnownBalance {
  accountId: string;
  /** "YYYY-MM-DD" */
  date: string;
  /** Above zero, money you owe; below, the card is in credit. */
  owedMinor: number;
  source: "bank" | "statement";
}

/** Port: cards and what is known about them. Implemented in src/data/cards. */
export interface CardRepository {
  /** Open credit cards and Flex accounts that aren't hidden. */
  cards(): Promise<CardAccount[]>;
  /** Every live transaction on these cards. */
  transactions(accountIds: readonly string[]): Promise<CardTransaction[]>;
  /** The latest balance each card's bank gave, if any. */
  bankBalances(): Promise<KnownBalance[]>;
  /** Statement balances you entered, one per card. */
  statements(): Promise<KnownBalance[]>;
  saveStatement(balance: Omit<KnownBalance, "source">): Promise<void>;
  removeStatement(accountId: string): Promise<void>;
}
