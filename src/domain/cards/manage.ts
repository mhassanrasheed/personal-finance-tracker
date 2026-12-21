import { parseMoneyToMinor } from "../importing/money";
import type { CardRepository } from "./card";
import { type CardSummary, summariseCard } from "./payoff";

export interface CardsOverview {
  cards: CardSummary[];
  /** What you owe on cards in pounds, cards in credit left out. */
  totalOwedMinor: number;
  /** The last month any card is forecast to be cleared in, or null when one isn't clearing or can't be told. */
  allClearBy: string | null;
}

export async function loadCards(repo: CardRepository): Promise<CardsOverview> {
  const cards = await repo.cards();
  const [txs, bank, statements] = await Promise.all([repo.transactions(cards.map((c) => c.id)), repo.bankBalances(), repo.statements()]);
  const known = [...bank, ...statements];
  const summaries = cards.flatMap((c) => summariseCard(c, txs, known) ?? []).sort((a, b) => b.owedMinor - a.owedMinor || a.card.name.localeCompare(b.card.name));
  const owing = summaries.filter((s) => s.card.currency === "GBP" && s.owedMinor > 0);
  const months = owing.map((s) => (s.forecast.status === "clearing" ? s.forecast.by : null));
  return {
    cards: summaries,
    totalOwedMinor: owing.reduce((t, s) => t + s.owedMinor, 0),
    allClearBy: owing.length && months.every((m) => m !== null) ? (months as string[]).sort().at(-1)! : null,
  };
}

export class CardInputError extends Error {
  override name = "CardInputError";
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** £1,000,000: anything above is a typing mistake. */
export const MAX_BALANCE_MINOR = 100_000_000;

/** Reads a statement balance: what you owed (in pounds, 0 for a cleared card) at the end of a day. */
export function parseStatement(input: { date: unknown; owed: unknown }, today: string): { date: string; owedMinor: number } {
  const date = typeof input.date === "string" ? input.date : "";
  if (!DAY.test(date) || Number.isNaN(Date.parse(date))) throw new CardInputError("Enter the statement date.");
  if (date > today) throw new CardInputError("The statement date can't be in the future.");
  const owedMinor = typeof input.owed === "string" ? parseMoneyToMinor(input.owed.replace(/^-/, "")) : null;
  if (owedMinor === null || owedMinor < 0) throw new CardInputError("Enter what you owed, for example 1250.40, or 0.");
  if (owedMinor > MAX_BALANCE_MINOR) throw new CardInputError("That balance is too high. The most is £1,000,000.");
  return { date, owedMinor };
}

/** Sets a card's balance from a statement, replacing the one entered before. Only for cards the bank gives no balance for. */
export async function setStatement(repo: CardRepository, accountId: string, input: { date: unknown; owed: unknown }, today: string): Promise<void> {
  const [cards, bank] = await Promise.all([repo.cards(), repo.bankBalances()]);
  if (!cards.some((c) => c.id === accountId)) throw new CardInputError("That card no longer exists.");
  if (bank.some((b) => b.accountId === accountId)) throw new CardInputError("Your bank already gives this card's balance.");
  await repo.saveStatement({ accountId, ...parseStatement(input, today) });
}

export const removeStatement = (repo: CardRepository, accountId: string) => repo.removeStatement(accountId);
