import type { LoanType } from "../model/values";
import type { LoanEntry } from "./entry";
import type { ClaimedName, SavedPerson } from "./ledger";

/** What you type in for an entry added by hand. */
export interface LoanInput {
  type: LoanType;
  date: string;
  amountMinor: number;
  note: string | null;
}

/** Port: storage for loans. Implemented in src/data/loans. */
export interface LoanRepository {
  /** Bank payments filed under Loans, transfers home marked as a loan, what Splitwise says, and entries added by hand. */
  entries(): Promise<LoanEntry[]>;
  people(): Promise<SavedPerson[]>;
  claimedNames(): Promise<ClaimedName[]>;
  /** Creates (no `id`) or renames a person, and gives them these names. Returns their id. */
  savePerson(person: { id: string | null; name: string; nameKeys: string[] }): Promise<string>;
  /** Moves one person's names and hand-added entries to another, and forgets the first. */
  mergePeople(fromId: string, intoId: string): Promise<void>;
  /** Takes a name away from a person, so its payments stand on their own again. */
  releaseName(personId: string, nameKey: string): Promise<void>;
  addEntry(personId: string, input: LoanInput): Promise<void>;
  /** False when the entry no longer exists. */
  updateEntry(id: string, personId: string, input: LoanInput): Promise<boolean>;
  removeEntry(id: string): Promise<boolean>;
  /** Says whether a loan sent home was you lending, or you paying someone back. */
  setTransferType(remittanceId: string, type: "lent" | "repaying"): Promise<boolean>;
}
