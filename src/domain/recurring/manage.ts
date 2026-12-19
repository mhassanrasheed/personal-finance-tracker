import { RECURRING_KINDS, type RecurringKind } from "../model/values";
import { type DetectInput, findRecurring, type Recurring, type RecurringChoice, type RecurringItem } from "./item";
import type { RecurringPayment } from "./payment";

/** Port: the payments to look through and your decisions. Implemented in src/data/recurring. */
export interface RecurringRepository {
  /** Payments out that could repeat: no transfers between your accounts, repayments, remittances or loans. */
  payments(): Promise<RecurringPayment[]>;
  /** The last day each account has any transaction for, by account id. */
  accountsThrough(): Promise<Map<string, string>>;
  /** Oldest decision first. */
  choices(): Promise<RecurringChoice[]>;
  /** Replaces the decisions on all these payments with one. */
  saveChoice(paymentIds: string[], choice: RecurringChoice): Promise<void>;
}

export class RecurringInputError extends Error {
  override name = "RecurringInputError";
}

const MAX_NAME = 80;

export async function loadRecurring(repo: RecurringRepository, today: string): Promise<Recurring> {
  const [payments, choices, accountsThrough] = await Promise.all([repo.payments(), repo.choices(), repo.accountsThrough()]);
  return findRecurring({ payments, choices, accountsThrough, today } satisfies DetectInput);
}

/** Changes your decision about the item holding a payment, keeping the parts you don't mention. */
async function decide(repo: RecurringRepository, paymentId: string, today: string, change: (item: RecurringItem) => Partial<RecurringChoice>): Promise<void> {
  const { items } = await loadRecurring(repo, today);
  const item = items.find((i) => i.payments.some((p) => p.id === paymentId));
  if (!item) throw new RecurringInputError("That recurring payment is no longer found.");
  const choice: RecurringChoice = {
    paymentId: item.id,
    kind: item.decided ? (item.kind as RecurringKind) : null,
    name: item.name === item.payee ? null : item.name,
    ...change(item),
  };
  await repo.saveChoice(item.payments.map((p) => p.id), choice);
}

/** Says what a payment is: a subscription, another regular bill, or not recurring. "auto" takes your decision back. */
export async function setRecurringKind(repo: RecurringRepository, paymentId: string, kind: unknown, today: string): Promise<void> {
  if (kind !== "auto" && !RECURRING_KINDS.includes(kind as RecurringKind)) throw new RecurringInputError("Pick what it is.");
  await decide(repo, paymentId, today, () => ({ kind: kind === "auto" ? null : (kind as RecurringKind) }));
}

/** Renames an item. An empty name goes back to the payee's. */
export async function renameRecurring(repo: RecurringRepository, paymentId: string, name: unknown, today: string): Promise<void> {
  const clean = typeof name === "string" ? name.trim().replace(/\s+/g, " ") : "";
  if (clean.length > MAX_NAME) throw new RecurringInputError(`Keep the name under ${MAX_NAME} characters.`);
  await decide(repo, paymentId, today, (item) => ({ name: clean === "" || clean === item.payee ? null : clean }));
}
