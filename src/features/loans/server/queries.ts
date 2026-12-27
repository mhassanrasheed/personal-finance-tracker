import "server-only";
import { DrizzleLoanRepository, DrizzleSettleUpRepository, getDb } from "@/data";
import { findPerson, loadLedger, loadLoanSuggestions, summariseLoans } from "@/domain/loans";
import { requireSession } from "@/features/auth";

export async function loadLoans() {
  await requireSession();
  const people = await loadLedger(new DrizzleLoanRepository(getDb()));
  return { people, summary: summariseLoans(people) };
}

/** One person, and everyone else they could be merged with. */
export async function loadLoanPerson(id: string) {
  await requireSession();
  const repo = new DrizzleLoanRepository(getDb());
  const person = await findPerson(repo, id);
  if (!person) return null;
  const others = (await loadLedger(repo))
    .filter((p) => p.id !== person.id)
    .map((p) => ({ id: p.id, name: p.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return { person, others };
}

/** Payments that may be loans or repayments but aren't filed under Loans. */
export async function loadPossibleRepayments() {
  await requireSession();
  return loadLoanSuggestions(new DrizzleSettleUpRepository(getDb()));
}
