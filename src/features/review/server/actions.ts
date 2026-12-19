"use server";

import { revalidatePath } from "next/cache";
import { DrizzleCategorisationRepository, DrizzleReviewRepository, getDb } from "@/data";
import { categoriseTransactions } from "@/domain/categorisation";
import { TX_KINDS, type TxKind } from "@/domain/model/values";
import { parseGroupKey, recategoriseTransaction, resolveReviewGroup, ReviewError } from "@/domain/review";
import { requireSession } from "@/features/auth";

export type ResolveState = { ok: true; message: string } | { ok: false; error: string } | null;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function parseKind(v: FormDataEntryValue | null, current: FormDataEntryValue | null): TxKind | null {
  if (typeof v !== "string" || !(TX_KINDS as readonly string[]).includes(v)) return null;
  // Only a kind you actually changed is saved as your choice.
  return v === current ? null : (v as TxKind);
}

export async function resolveGroup(_prev: ResolveState, form: FormData): Promise<ResolveState> {
  await requireSession();
  const group = parseGroupKey(form.get("group"));
  const categoryId = form.get("category");
  if (!group || typeof categoryId !== "string" || !UUID.test(categoryId)) return { ok: false, error: "Pick a category first." };

  const db = getDb();
  try {
    const result = await resolveReviewGroup(new DrizzleReviewRepository(db), {
      group,
      categoryId,
      kind: parseKind(form.get("kind"), form.get("currentKind")),
      remember: form.get("remember") === "on",
    });
    // A new shop rule also re-files that shop's other automatic rows.
    if (result.ruleSaved) await categoriseTransactions(new DrizzleCategorisationRepository(db), { redo: true });
    revalidatePath("/review");
    revalidatePath("/transactions");
    return {
      ok: true,
      message: `${result.updated} transaction${result.updated === 1 ? "" : "s"} saved${result.ruleSaved ? ", and future ones from this shop will be filed the same way" : ""}.`,
    };
  } catch (e) {
    if (e instanceof ReviewError) return { ok: false, error: e.message };
    console.error("Review save failed:", e instanceof Error ? e.name : "unknown error");
    return { ok: false, error: "Couldn't save. Nothing was changed. Please try again." };
  }
}

export type ChangeCategoryState = { ok: true; message: string } | { ok: false; error: string } | null;

/** Changes one transaction's category from wherever it's listed (Transactions page, a trip). */
export async function changeCategory(_prev: ChangeCategoryState, form: FormData): Promise<ChangeCategoryState> {
  await requireSession();
  const transactionId = form.get("transactionId");
  const categoryId = form.get("category");
  if (typeof transactionId !== "string" || !UUID.test(transactionId)) return { ok: false, error: "That transaction no longer exists." };
  if (typeof categoryId !== "string" || !UUID.test(categoryId)) return { ok: false, error: "Pick a category first." };

  const db = getDb();
  try {
    const result = await recategoriseTransaction(new DrizzleReviewRepository(db), {
      transactionId,
      categoryId,
      remember: form.get("remember") === "on",
    });
    if (result.ruleSaved) await categoriseTransactions(new DrizzleCategorisationRepository(db), { redo: true });
    // Totals on the trips, review and transactions pages all depend on categories.
    revalidatePath("/", "layout");
    return { ok: true, message: result.ruleSaved ? "Saved, for every payment to this shop." : "Saved." };
  } catch (e) {
    if (e instanceof ReviewError) return { ok: false, error: e.message };
    console.error("Category change failed:", e instanceof Error ? e.name : "unknown error");
    return { ok: false, error: "Couldn't save. Please try again." };
  }
}
