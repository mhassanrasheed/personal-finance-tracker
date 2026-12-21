import "server-only";
import { cache } from "react";
import { DrizzleSharedSpendingRepository, getDb } from "@/data";
import { candidatesFor, loadSharedSpending, type SharedSpending } from "@/domain/shared-spending";
import { requireSession } from "@/features/auth";

/** Splitwise bills matched to your payments, worked out once per request. Every spending total uses this. */
export const sharedSpending = cache((): Promise<SharedSpending> => loadSharedSpending(new DrizzleSharedSpendingRepository(getDb())));

export async function loadSharedBillsPage() {
  await requireSession();
  const repo = new DrizzleSharedSpendingRepository(getDb());
  const [shared, payments, links] = await Promise.all([sharedSpending(), repo.payments(), repo.links()]);
  const taken = new Set([...shared.payments.keys(), ...links.map((l) => l.transactionId)]);
  const byId = new Map(payments.map((p) => [p.id, p]));
  return {
    shared,
    candidates: new Map(shared.unmatched.map((b) => [b.id, candidatesFor(b, payments, taken).slice(0, 8)])),
    unlinked: links.flatMap((l) => (l.expenseId === null && byId.has(l.transactionId) ? [byId.get(l.transactionId)!] : [])),
  };
}
