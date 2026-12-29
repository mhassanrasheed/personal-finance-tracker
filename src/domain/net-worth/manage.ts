import { type CardRepository, loadCards } from "../cards";
import type { DashboardRepository } from "../dashboard";
import { parseStatementDate } from "../importing/dates";
import { parseMoneyToMinor } from "../importing/money";
import { loadLedger, type LoanRepository } from "../loans";
import type { PotRepository } from "../pots";
import { type NetWorth, summariseNetWorth } from "./net-worth";
import type { AccountReading, HeldAccount, InvestmentValue, NetWorthRepository } from "./repository";

export interface NetWorthSources {
  netWorth: NetWorthRepository;
  cards: CardRepository;
  pots: PotRepository;
  loans: LoanRepository;
  rows: Pick<DashboardRepository, "rowsBetween">;
}

export interface NetWorthPageData extends NetWorth {
  today: string;
  /** Accounts the bank gives no balance for, with the balances you entered, newest first. */
  byHand: { account: HeldAccount; entries: AccountReading[] }[];
  /** Investments with the values you entered, newest first. */
  investments: { name: string; entries: InvestmentValue[] }[];
  /** Banks whose pots can't be read, so aren't counted. */
  potsUnavailable: { bank: string; reason: string }[];
}

const newestFirst = (a: { day: string }, b: { day: string }) => b.day.localeCompare(a.day);

export async function loadNetWorth(from: NetWorthSources, today: string): Promise<NetWorthPageData> {
  const { netWorth: repo, pots, cards } = from;
  const accounts = await repo.accounts();
  const [moves, bankBalances, enteredBalances, investmentValues, overview, people, storedPots, potSnapshots, potsUnavailable, potsFrom] = await Promise.all([
    repo.moves(accounts.map((a) => a.id)),
    repo.bankBalances(),
    repo.enteredBalances(),
    repo.investmentValues(),
    loadCards(cards),
    loadLedger(from.loans),
    pots.pots(),
    pots.snapshots(),
    pots.unavailable(),
    pots.historyFrom(),
  ]);
  const firstDay = moves.reduce((a, m) => (m.day < a ? m.day : a), today);
  const [cardTransactions, potTransfers, rows] = await Promise.all([
    cards.transactions(overview.cards.map((c) => c.card.id)),
    pots.transfers(potsFrom ?? today),
    from.rows.rowsBetween(firstDay, today),
  ]);
  const byBank = new Set(bankBalances.map((b) => b.accountId));
  const names = [...new Set(investmentValues.map((v) => v.name))];
  return {
    ...summariseNetWorth({ today, accounts, moves, bankBalances, enteredBalances, investmentValues, rows, pots: storedPots, potTransfers, potSnapshots, cards: overview.cards, cardTransactions, people }),
    today,
    byHand: accounts
      .filter((a) => a.currency === "GBP" && !byBank.has(a.id))
      .map((account) => ({ account, entries: enteredBalances.filter((e) => e.accountId === account.id).sort(newestFirst) })),
    investments: names.map((name) => ({ name, entries: investmentValues.filter((v) => v.name === name).sort(newestFirst) })),
    potsUnavailable,
  };
}

export class NetWorthInputError extends Error {
  override name = "NetWorthInputError";
}

/** £10,000,000: anything above is a typing mistake. */
export const MAX_VALUE_MINOR = 1_000_000_000;
const MAX_NAME = 60;

function parseDay(input: unknown, today: string): string {
  const day = parseStatementDate(typeof input === "string" ? input : "");
  if (!day) throw new NetWorthInputError("Enter the date.");
  if (day > today) throw new NetWorthInputError("The date can't be in the future.");
  return day;
}

function parseAmount(input: unknown, what: string): number {
  const minor = typeof input === "string" ? parseMoneyToMinor(input.replace(/−/g, "-")) : null;
  if (minor === null) throw new NetWorthInputError(`Enter ${what}, for example 1250.40, or 0.`);
  if (Math.abs(minor) > MAX_VALUE_MINOR) throw new NetWorthInputError("That amount is too high. The most is £10,000,000.");
  return minor;
}

/** Records an account's balance at the end of a day; below zero when overdrawn. Only for accounts the bank gives no balance for. */
export async function enterBalance(repo: NetWorthRepository, accountId: string, input: { date: unknown; amount: unknown }, today: string): Promise<void> {
  const [accounts, bank] = await Promise.all([repo.accounts(), repo.bankBalances()]);
  if (!accounts.some((a) => a.id === accountId)) throw new NetWorthInputError("That account no longer exists.");
  if (bank.some((b) => b.accountId === accountId)) throw new NetWorthInputError("Your bank already gives this account's balance.");
  await repo.saveBalance({ accountId, day: parseDay(input.date, today), valueMinor: parseAmount(input.amount, "the balance") });
}

/** Records what an investment was worth on a day. A name entered before, in any case, is the same investment. */
export async function enterInvestmentValue(repo: NetWorthRepository, input: { name: unknown; date: unknown; amount: unknown }, today: string): Promise<void> {
  const name = typeof input.name === "string" ? input.name.trim().replace(/\s+/g, " ") : "";
  if (!name) throw new NetWorthInputError("Enter the investment's name.");
  if (name.length > MAX_NAME) throw new NetWorthInputError(`Use a name of up to ${MAX_NAME} letters.`);
  const day = parseDay(input.date, today);
  const valueMinor = parseAmount(input.amount, "what it was worth");
  if (valueMinor < 0) throw new NetWorthInputError("An investment can't be worth less than £0.");
  const same = (await repo.investmentValues()).find((v) => v.name.toLowerCase() === name.toLowerCase());
  await repo.saveInvestmentValue({ name: same?.name ?? name, day, valueMinor });
}
