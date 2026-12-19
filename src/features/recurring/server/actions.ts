"use server";

import { revalidatePath } from "next/cache";
import { DrizzleRecurringRepository, getDb } from "@/data";
import { todayUk } from "@/domain/importing";
import { RecurringInputError, type RecurringRepository, renameRecurring, setRecurringKind } from "@/domain/recurring";
import { requireSession } from "@/features/auth";

export type RecurringFormState = { ok: true; message: string } | { ok: false; error: string } | null;

async function change(work: (repo: RecurringRepository) => Promise<void>): Promise<RecurringFormState> {
  await requireSession();
  try {
    await work(new DrizzleRecurringRepository(getDb()));
    revalidatePath("/subscriptions");
    return { ok: true, message: "Saved." };
  } catch (e) {
    if (e instanceof RecurringInputError) return { ok: false, error: e.message };
    console.error("Recurring change failed:", e instanceof Error ? e.name : "unknown error");
    return { ok: false, error: "Couldn't save. Please try again." };
  }
}

export async function saveRecurringKind(_prev: RecurringFormState, form: FormData): Promise<RecurringFormState> {
  return change((repo) => setRecurringKind(repo, String(form.get("id") ?? ""), form.get("kind"), todayUk()));
}

export async function saveRecurringName(_prev: RecurringFormState, form: FormData): Promise<RecurringFormState> {
  return change((repo) => renameRecurring(repo, String(form.get("id") ?? ""), form.get("name"), todayUk()));
}
