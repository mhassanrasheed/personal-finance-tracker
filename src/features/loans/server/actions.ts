"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { DrizzleCategorisationRepository, DrizzleLoanRepository, DrizzleReviewRepository, DrizzleSettleUpRepository, DrizzleSplitwiseRepository, getDb } from "@/data";
import { categoriseTransactions } from "@/domain/categorisation";
import { MAX_IMPORT_BYTES, todayUk } from "@/domain/importing";
import { addEntry, confirmLoanPayment, isLoanType, keepAsFiled, LoanInputError, type LoanRepository, mergePeople, parseLoanInput, parsePersonName, renamePerson, separateName, updateEntry } from "@/domain/loans";
import { importSplitwise, parseSplitwiseExport, SplitwiseFileError } from "@/domain/splitwise";
import { requireSession } from "@/features/auth";

export type LoanFormState = { ok: true; message: string } | { ok: false; error: string } | null;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const text = (form: FormData, key: string) => {
  const v = form.get(key);
  return typeof v === "string" ? v : "";
};

/** New settle-ups or names can say what a payment was, or that an earlier match no longer holds: file again. */
const refile = () => categoriseTransactions(new DrizzleCategorisationRepository(getDb()), { redo: true });

/**
 * Runs one change. `work` returns what to say; input mistakes come back as their own message.
 * Pass `names` when it changes who a name belongs to.
 */
async function change(work: (repo: LoanRepository) => Promise<string>, { names = false } = {}): Promise<LoanFormState> {
  await requireSession();
  try {
    const message = await work(new DrizzleLoanRepository(getDb()));
    if (names) await refile();
    revalidatePath("/", "layout");
    return { ok: true, message };
  } catch (e) {
    if (e instanceof LoanInputError) return { ok: false, error: e.message };
    console.error("Loan change failed:", e instanceof Error ? e.name : "unknown error");
    return { ok: false, error: "Couldn't save. Please try again." };
  }
}

export async function saveLoanEntry(_prev: LoanFormState, form: FormData): Promise<LoanFormState> {
  const id = text(form, "id");
  return change(async (repo) => {
    const name = parsePersonName(form.get("person"));
    const input = parseLoanInput(Object.fromEntries(form), todayUk());
    if (id === "") {
      await addEntry(repo, name, input);
      return "Added.";
    }
    if (!UUID.test(id)) throw new LoanInputError("That entry no longer exists.");
    await updateEntry(repo, id, name, input);
    return "Saved.";
  });
}

export async function deleteLoanEntry(form: FormData): Promise<void> {
  const id = text(form, "id");
  if (UUID.test(id))
    await change(async (repo) => {
      await repo.removeEntry(id);
      return "Deleted.";
    });
}

export async function changeTransferType(_prev: LoanFormState, form: FormData): Promise<LoanFormState> {
  const id = text(form, "id");
  const type = text(form, "type");
  return change(async (repo) => {
    if (type !== "lent" && type !== "repaying") throw new LoanInputError("Pick what happened.");
    if (!UUID.test(id) || !(await repo.setTransferType(id, type))) throw new LoanInputError("That transfer no longer exists.");
    return "Saved.";
  });
}

export async function renameLoanPerson(_prev: LoanFormState, form: FormData): Promise<LoanFormState> {
  const id = text(form, "id");
  let savedId = id;
  const state = await change(async (repo) => {
    savedId = await renamePerson(repo, id, parsePersonName(form.get("name")));
    return "Saved.";
  }, { names: true });
  if (savedId !== id) redirect(`/loans/${savedId}`);
  return state;
}

export async function mergeLoanPeople(_prev: LoanFormState, form: FormData): Promise<LoanFormState> {
  let target = "";
  const state = await change(async (repo) => {
    target = await mergePeople(repo, text(form, "id"), text(form, "into"));
    return "Merged.";
  }, { names: true });
  if (state?.ok) redirect(`/loans/${target}`);
  return state;
}

export async function separateLoanName(_prev: LoanFormState, form: FormData): Promise<LoanFormState> {
  return change(async (repo) => {
    await separateName(repo, text(form, "id"), text(form, "key"));
    return "Separated.";
  }, { names: true });
}

/** Reads a Splitwise export into the ledger. Says how many entries changed, never what they were. */
export async function importSplitwiseFile(_prev: LoanFormState, form: FormData): Promise<LoanFormState> {
  await requireSession();
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Choose the Splitwise export (JSON)." };
  if (!/\.json$/i.test(file.name)) return { ok: false, error: "Choose the JSON export. Splitwise's spreadsheets can't be read." };
  if (file.size > MAX_IMPORT_BYTES) return { ok: false, error: "That file is over 5 MB." };
  try {
    const r = await importSplitwise(new DrizzleSplitwiseRepository(getDb()), parseSplitwiseExport(await file.text()));
    await refile();
    revalidatePath("/", "layout");
    const parts = [`${r.added} added`, r.updated && `${r.updated} changed`, r.removed && `${r.removed} removed`, r.unchanged && `${r.unchanged} already here`, r.unreadable && `${r.unreadable} couldn't be read`];
    return { ok: true, message: `Imported: ${parts.filter(Boolean).join(", ")}.` };
  } catch (e) {
    if (e instanceof SplitwiseFileError) return { ok: false, error: e.message };
    console.error("Splitwise import failed:", e instanceof Error ? e.name : "unknown error");
    return { ok: false, error: "The import failed. Nothing was saved. Please try again." };
  }
}

/** Files a suggested payment as a loan or repayment with someone. */
export async function confirmSuggestion(_prev: LoanFormState, form: FormData): Promise<LoanFormState> {
  const paymentId = text(form, "payment");
  const type = text(form, "type");
  return change(async (loans) => {
    if (!UUID.test(paymentId) || !isLoanType(type)) throw new LoanInputError("That payment no longer exists.");
    const db = getDb();
    await confirmLoanPayment({ loans, settleUps: new DrizzleSettleUpRepository(db), review: new DrizzleReviewRepository(db) }, { paymentId, personId: text(form, "person"), type });
    return "Saved.";
  }, { names: true });
}

/** Says a suggested payment is filed right already. */
export async function dismissSuggestion(_prev: LoanFormState, form: FormData): Promise<LoanFormState> {
  const paymentId = text(form, "payment");
  return change(async () => {
    if (!UUID.test(paymentId)) throw new LoanInputError("That payment no longer exists.");
    const db = getDb();
    await keepAsFiled({ settleUps: new DrizzleSettleUpRepository(db), review: new DrizzleReviewRepository(db) }, paymentId);
    return "Saved.";
  });
}
