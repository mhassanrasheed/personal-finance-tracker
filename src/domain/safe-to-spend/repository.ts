import type { TxKind } from "../model/values";

/** A current account: money you can spend today. */
export interface SpendAccount {
  id: string;
  name: string;
  currency: string;
  /** The day of its last transaction, or null with none. */
  through: string | null;
}

export interface Pay {
  accountId: string;
  /** "YYYY-MM-DD" */
  date: string;
  amountMinor: number;
}

/** A card or Flex repayment as the account that paid it shows it. The amount is above zero. */
export interface BankRepayment extends Pay {
  kind: Extract<TxKind, "card_repayment" | "flex_repayment">;
}

/** Port: what Safe to spend needs that no other page reads. Implemented in src/data/safe-to-spend. */
export interface SafeToSpendRepository {
  /** Open current accounts that aren't hidden. */
  accounts(): Promise<SpendAccount[]>;
  /** Money in filed as Salary since a day. */
  pay(from: string): Promise<Pay[]>;
  /** Card and Flex repayments out of any account since a day. */
  repayments(from: string): Promise<BankRepayment[]>;
}
