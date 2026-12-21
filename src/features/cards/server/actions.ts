"use server";

import { revalidatePath } from "next/cache";
import { DrizzleCardRepository, getDb } from "@/data";
import { CardInputError, removeStatement, setStatement } from "@/domain/cards";
import { todayUk } from "@/domain/importing";
import { requireSession } from "@/features/auth";

export type StatementFormState = { ok: false; error: string } | { ok: true } | null;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function change(form: FormData, work: (repo: DrizzleCardRepository, accountId: string) => Promise<void>): Promise<StatementFormState> {
  await requireSession();
  const accountId = String(form.get("account") ?? "");
  try {
    if (!UUID.test(accountId)) throw new CardInputError("That card no longer exists.");
    await work(new DrizzleCardRepository(getDb()), accountId);
  } catch (e) {
    if (e instanceof CardInputError) return { ok: false, error: e.message };
    console.error("Card statement change failed:", e instanceof Error ? e.name : "unknown error");
    return { ok: false, error: "Couldn't save. Please try again." };
  }
  revalidatePath("/cards");
  return { ok: true };
}

export async function saveCardStatement(_prev: StatementFormState, form: FormData): Promise<StatementFormState> {
  return change(form, (repo, id) => setStatement(repo, id, { date: form.get("date"), owed: form.get("owed") }, todayUk()));
}

export async function removeCardStatement(_prev: StatementFormState, form: FormData): Promise<StatementFormState> {
  return change(form, (repo, id) => removeStatement(repo, id));
}
