"use server";

import { revalidatePath } from "next/cache";
import { DrizzleBudgetRepository, getDb } from "@/data";
import { BudgetInputError, removeBudget, setBudget } from "@/domain/budgets";
import { requireSession } from "@/features/auth";

/** `limit` is what was typed, so it can be corrected. */
export type BudgetFormState = { ok: true } | { ok: false; error: string; limit: string } | null;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Saves a category's monthly limit, or removes it when the form was sent with the Remove button. */
export async function saveBudget(_prev: BudgetFormState, form: FormData): Promise<BudgetFormState> {
  await requireSession();
  const typed = form.get("limit");
  const limit = typeof typed === "string" ? typed : "";
  const categoryId = form.get("categoryId");
  if (typeof categoryId !== "string" || !UUID.test(categoryId)) return { ok: false, error: "That category no longer exists.", limit };
  try {
    const repo = new DrizzleBudgetRepository(getDb());
    if (form.get("intent") === "remove") await removeBudget(repo, categoryId);
    else await setBudget(repo, categoryId, limit);
  } catch (e) {
    if (e instanceof BudgetInputError) return { ok: false, error: e.message, limit };
    console.error("Budget save failed:", e instanceof Error ? e.name : "unknown error");
    return { ok: false, error: "Couldn't save the budget. Please try again.", limit };
  }
  revalidatePath("/budgets");
  revalidatePath("/");
  return { ok: true };
}
