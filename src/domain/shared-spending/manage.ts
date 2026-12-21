import type { SharedBill, SharedLink, SharedPayment } from "./bill";
import { findSharedSpending, type SharedSpending } from "./match";

/** Port: Splitwise bills, payments that could be them, and your links. Implemented in src/data/shared-spending. */
export interface SharedSpendingRepository {
  bills(): Promise<SharedBill[]>;
  /** Spending out of your accounts: no transfers, repayments, cash, loans or money sent abroad. */
  payments(): Promise<SharedPayment[]>;
  links(): Promise<SharedLink[]>;
  /** The first day of any transaction, or null with none. */
  firstDay(): Promise<string | null>;
  saveLink(link: SharedLink): Promise<void>;
  removeLink(transactionId: string): Promise<void>;
}

export class SharedSpendingError extends Error {
  override name = "SharedSpendingError";
}

export async function loadSharedSpending(repo: SharedSpendingRepository): Promise<SharedSpending> {
  const [bills, payments, links, countFrom] = await Promise.all([repo.bills(), repo.payments(), repo.links(), repo.firstDay()]);
  return findSharedSpending({ bills, payments, links, countFrom });
}

/** Says a payment is no bill, so all of it counts again. */
export async function unlinkPayment(repo: SharedSpendingRepository, transactionId: string): Promise<void> {
  const shared = await loadSharedSpending(repo);
  if (!shared.payments.has(transactionId)) throw new SharedSpendingError("That payment isn't linked to a bill.");
  await repo.saveLink({ transactionId, expenseId: null });
}

/** Says a payment paid a bill you paid for, whatever its amount or date. */
export async function linkPayment(repo: SharedSpendingRepository, transactionId: string, expenseId: number): Promise<void> {
  const [bills, payments] = await Promise.all([repo.bills(), repo.payments()]);
  const bill = bills.find((b) => b.id === expenseId);
  if (!bill || bill.paidMinor <= 0) throw new SharedSpendingError("That bill isn't one you paid for.");
  if (!payments.some((p) => p.id === transactionId)) throw new SharedSpendingError("That payment can't be a shared bill.");
  const links = await repo.links();
  const other = links.find((l) => l.expenseId === expenseId && l.transactionId !== transactionId);
  if (other) await repo.removeLink(other.transactionId);
  await repo.saveLink({ transactionId, expenseId });
}

/** Forgets what you said about a payment, so it is matched automatically again. */
export const forgetLink = (repo: SharedSpendingRepository, transactionId: string) => repo.removeLink(transactionId);
