"use server";

import { revalidatePath } from "next/cache";
import { DrizzleAiReviewRepository, DrizzleCategorisationRepository, DrizzleReviewRepository, getDb } from "@/data";
import { AiReviewError, applyReviewResult, categoriseTransactions } from "@/domain/categorisation";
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
    // Totals go by kind, which follows the category here. A new shop rule also re-files that shop's other automatic rows.
    await categoriseTransactions(new DrizzleCategorisationRepository(db), { redo: result.ruleSaved });
    revalidatePath("/", "layout");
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
    await categoriseTransactions(new DrizzleCategorisationRepository(db), { redo: result.ruleSaved });
    // Totals on the trips, review and transactions pages all depend on categories.
    revalidatePath("/", "layout");
    return { ok: true, message: result.ruleSaved ? "Saved, for every payment to this shop." : "Saved." };
  } catch (e) {
    if (e instanceof ReviewError) return { ok: false, error: e.message };
    console.error("Category change failed:", e instanceof Error ? e.name : "unknown error");
    return { ok: false, error: "Couldn't save. Please try again." };
  }
}

export type AiImportState =
  | { ok: true; message: string; insights: string[] }
  | { ok: false; error: string }
  | null;

/** The assistant's answer is a small JSON file; anything bigger isn't one. */
const MAX_RESULT_BYTES = 5 * 1024 * 1024;

/** Imports an AI assistant's answers to a review file. */
export async function importAiReview(_prev: AiImportState, form: FormData): Promise<AiImportState> {
  await requireSession();
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Choose the assistant's answer file first." };
  if (file.size > MAX_RESULT_BYTES) return { ok: false, error: "That file is too big to be an answer file." };

  const db = getDb();
  try {
    const s = await applyReviewResult(new DrizzleAiReviewRepository(db), await file.text());
    // Kinds follow the new categories, and new shop rules also file the shop's other automatic rows.
    await categoriseTransactions(new DrizzleCategorisationRepository(db), { redo: s.rulesSaved > 0 });
    revalidatePath("/", "layout");
    const parts = [`Filed ${s.applied} transaction${s.applied === 1 ? "" : "s"}`];
    if (s.flagged) parts.push(`${s.flagged} left here to check because the assistant wasn't sure`);
    if (s.rulesSaved) parts.push(`${s.rulesSaved} shop${s.rulesSaved === 1 ? "" : "s"} will be filed the same way from now on`);
    if (s.skipped) parts.push(`${s.skipped} skipped (filed by you already, not found, or an unknown category)`);
    return { ok: true, message: `${parts.join(". ")}.`, insights: s.insights };
  } catch (e) {
    if (e instanceof AiReviewError) return { ok: false, error: e.message };
    console.error("AI review import failed:", e instanceof Error ? e.name : "unknown error");
    return { ok: false, error: "Couldn't import that file. Nothing was changed. Please try again." };
  }
}
