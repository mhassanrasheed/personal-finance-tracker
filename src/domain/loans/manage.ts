import { parseMoneyToMinor } from "../importing/money";
import { LOAN_TYPES, type LoanType } from "../model/values";
import { buildLedger, type LoanPerson } from "./ledger";
import { autoPersonId, isAutoPersonId, nameKey } from "./names";
import type { LoanInput, LoanRepository } from "./repository";

export class LoanInputError extends Error {
  override name = "LoanInputError";
}

export const isLoanType = (v: unknown): v is LoanType => (LOAN_TYPES as readonly unknown[]).includes(v);

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const isDay = (d: string) => DATE.test(d) && !Number.isNaN(Date.parse(d)) && new Date(`${d}T00:00:00Z`).toISOString().startsWith(d);
const str = (v: unknown) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "");

export function parseLoanInput(form: Record<string, unknown>, today: string): LoanInput {
  if (!isLoanType(form.type)) throw new LoanInputError("Pick what happened.");
  const date = str(form.date);
  if (!isDay(date)) throw new LoanInputError("Enter the date.");
  if (date > today) throw new LoanInputError("The date can't be in the future.");
  const amountMinor = parseMoneyToMinor(str(form.amount));
  if (amountMinor === null || amountMinor <= 0) throw new LoanInputError("Enter the amount as a number, like 250 or 250.00.");
  return { type: form.type, date, amountMinor, note: str(form.note).slice(0, 200) || null };
}

export function parsePersonName(v: unknown): string {
  const name = str(v).slice(0, 80);
  if (nameKey(name) === "") throw new LoanInputError("Enter a name.");
  return name;
}

export async function loadLedger(repo: LoanRepository): Promise<LoanPerson[]> {
  const [entries, people, claimed] = await Promise.all([repo.entries(), repo.people(), repo.claimedNames()]);
  return buildLedger(entries, people, claimed);
}

/**
 * Finds a person by their address. A name you have since saved or merged is found under the person it
 * went to, so check the id of what comes back.
 */
export async function findPerson(repo: LoanRepository, id: string): Promise<LoanPerson | null> {
  const ledger = await loadLedger(repo);
  const exact = ledger.find((p) => p.id === id);
  if (exact || !isAutoPersonId(id)) return exact ?? null;
  return ledger.find((p) => p.names.some((n) => autoPersonId(n.key) === id)) ?? null;
}

async function mustFind(repo: LoanRepository, id: string): Promise<LoanPerson> {
  const person = await findPerson(repo, id);
  if (!person) throw new LoanInputError("That person no longer exists.");
  return person;
}

/** Saves a person under `name`, keeping hold of every name their payments came with. */
const save = (repo: LoanRepository, p: LoanPerson, name = p.name) =>
  repo.savePerson({ id: p.saved ? p.id : null, name, nameKeys: [...new Set([...p.names.map((n) => n.key), ...(p.saved ? [nameKey(p.name)] : [])])] });

/** Changes what a person is called. Returns their id, which changes the first time they are saved. */
export async function renamePerson(repo: LoanRepository, id: string, name: string): Promise<string> {
  const person = await mustFind(repo, id);
  const taken = (await loadLedger(repo)).some((p) => p.id !== person.id && goesBy(p, nameKey(name)));
  if (taken) throw new LoanInputError("Someone else already has that name. Merge the two instead.");
  return save(repo, person, name);
}

/** Says two people are one. The second one's name stays. Returns their id. */
export async function mergePeople(repo: LoanRepository, id: string, intoId: string): Promise<string> {
  const [from, into] = [await mustFind(repo, id), await mustFind(repo, intoId)];
  if (from.id === into.id) throw new LoanInputError("Pick someone else to merge with.");
  const target = await save(repo, into);
  await repo.mergePeople(await save(repo, from), target);
  return target;
}

/** Undoes a merge for one name: its payments stand on their own again. */
export async function separateName(repo: LoanRepository, id: string, key: string): Promise<void> {
  const person = await mustFind(repo, id);
  if (!canSeparate(person, key)) throw new LoanInputError("That name can't be separated.");
  await repo.releaseName(person.id, key);
}

/** A saved person's other names can be separated, but not the name they go by. */
export const canSeparate = (p: LoanPerson, key: string) => p.saved && key !== nameKey(p.name) && p.names.some((n) => n.key === key);

const goesBy = (p: LoanPerson, key: string) => nameKey(p.name) === key || p.names.some((n) => n.key === key);

/** The person a typed name means, saved if they weren't yet. */
async function personNamed(repo: LoanRepository, name: string): Promise<string> {
  const key = nameKey(name);
  const ledger = await loadLedger(repo);
  const person = ledger.find((p) => nameKey(p.name) === key) ?? ledger.find((p) => goesBy(p, key));
  if (person) return person.saved ? person.id : save(repo, person);
  const [people, claimed] = await Promise.all([repo.people(), repo.claimedNames()]);
  // Saved earlier, with no entries left.
  const idle = claimed.find((c) => c.key === key)?.personId ?? people.find((p) => nameKey(p.name) === key)?.id;
  return idle ?? repo.savePerson({ id: null, name, nameKeys: [key] });
}

export async function addEntry(repo: LoanRepository, name: string, input: LoanInput): Promise<void> {
  await repo.addEntry(await personNamed(repo, name), input);
}

export async function updateEntry(repo: LoanRepository, entryId: string, name: string, input: LoanInput): Promise<void> {
  if (!(await repo.updateEntry(entryId, await personNamed(repo, name), input))) throw new LoanInputError("That entry no longer exists.");
}
