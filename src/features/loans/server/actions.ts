"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { DrizzleLoanRepository, getDb } from "@/data";
import { todayUk } from "@/domain/importing";
import { addEntry, LoanInputError, type LoanRepository, mergePeople, parseLoanInput, parsePersonName, renamePerson, separateName, updateEntry } from "@/domain/loans";
import { requireSession } from "@/features/auth";

export type LoanFormState = { ok: true; message: string } | { ok: false; error: string } | null;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const text = (form: FormData, key: string) => {
  const v = form.get(key);
  return typeof v === "string" ? v : "";
};

/** Runs one change. `work` returns what to say; input mistakes come back as their own message. */
async function change(work: (repo: LoanRepository) => Promise<string>): Promise<LoanFormState> {
  await requireSession();
  try {
    const message = await work(new DrizzleLoanRepository(getDb()));
    revalidatePath("/loans", "layout");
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
  });
  if (savedId !== id) redirect(`/loans/${savedId}`);
  return state;
}

export async function mergeLoanPeople(_prev: LoanFormState, form: FormData): Promise<LoanFormState> {
  let target = "";
  const state = await change(async (repo) => {
    target = await mergePeople(repo, text(form, "id"), text(form, "into"));
    return "Merged.";
  });
  if (state?.ok) redirect(`/loans/${target}`);
  return state;
}

export async function separateLoanName(_prev: LoanFormState, form: FormData): Promise<LoanFormState> {
  return change(async (repo) => {
    await separateName(repo, text(form, "id"), text(form, "key"));
    return "Separated.";
  });
}
