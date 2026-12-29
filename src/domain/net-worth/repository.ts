import type { DayMove, Reading } from "./value-at";

/** A current, savings or wallet account: money you have. */
export interface HeldAccount {
  id: string;
  name: string;
  /** The bank's name, e.g. "Barclays". */
  institution: string;
  currency: string;
}

export interface AccountReading extends Reading {
  accountId: string;
}

/** What an investment was worth on a day, as you entered it. Values with the same name belong to one investment. */
export interface InvestmentValue extends Reading {
  id: string;
  name: string;
}

/** Port: account balances, and the values entered by hand. Implemented in src/data/net-worth. */
export interface NetWorthRepository {
  /** Open accounts that hold money and aren't hidden. Cards and Flex are read with the cards. */
  accounts(): Promise<HeldAccount[]>;
  /** What moved on each account each day. */
  moves(accountIds: readonly string[]): Promise<(DayMove & { accountId: string })[]>;
  /** The last balance the bank gave on each UK day. */
  bankBalances(): Promise<AccountReading[]>;
  enteredBalances(): Promise<AccountReading[]>;
  /** Replaces a balance entered for the same day. */
  saveBalance(balance: AccountReading): Promise<void>;
  removeBalance(accountId: string, day: string): Promise<void>;
  investmentValues(): Promise<InvestmentValue[]>;
  /** Replaces a value entered for the same investment and day. */
  saveInvestmentValue(value: Omit<InvestmentValue, "id">): Promise<void>;
  removeInvestmentValue(id: string): Promise<void>;
}
