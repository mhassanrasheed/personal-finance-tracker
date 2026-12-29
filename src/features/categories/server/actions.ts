"use server";

import { revalidatePath } from "next/cache";
import { DrizzleCategorisationRepository, DrizzleCategoryRepository, DrizzleClassificationRepository, DrizzleRuleRepository, getDb } from "@/data";
import { addCategory, CategoryError, deleteCategory, renameCategory } from "@/domain/categories";
import { categoriseTransactions } from "@/domain/categorisation";
import { classifyTransactions } from "@/domain/classification";
import { requireSession } from "@/features/auth";

export type FormState = { ok: true; message: string } | { ok: false; error: string; name?: string } | null;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function idOf(form: FormData, field: string, missing: string): string {
  const v = form.get(field);
  if (typeof v !== "string" || !UUID.test(v)) throw new CategoryError(missing);
  return v;
}

const payments = (n: number) => `${n.toLocaleString("en-GB")} payment${n === 1 ? "" : "s"}`;

/** Runs one change and says how it went. What was typed goes back with an error, so it isn't lost. */
async function change(form: FormData, work: () => Promise<string>): Promise<FormState> {
  await requireSession();
  try {
    const message = await work();
    // Categories show on nearly every page.
    revalidatePath("/", "layout");
    return { ok: true, message };
  } catch (e) {
    const name = form.get("name");
    const typed = typeof name === "string" ? { name } : {};
    if (e instanceof CategoryError) return { ok: false, error: e.message, ...typed };
    console.error("Category change failed:", e instanceof Error ? e.name : "unknown error");
    return { ok: false, error: "Couldn't save. Please try again.", ...typed };
  }
}

export async function addOne(_prev: FormState, form: FormData): Promise<FormState> {
  return change(form, async () => {
    const parentId = form.get("parent") ? idOf(form, "parent", "Pick another category to put it in.") : null;
    const name = await addCategory(new DrizzleCategoryRepository(getDb()), { name: form.get("name"), parentId });
    return `Added ${name}. It's in every category list now.`;
  });
}

export async function renameOne(_prev: FormState, form: FormData): Promise<FormState> {
  return change(form, async () => {
    const name = await renameCategory(new DrizzleCategoryRepository(getDb()), idOf(form, "id", "That category no longer exists."), form.get("name"));
    return `Renamed to ${name}.`;
  });
}

export async function deleteOne(_prev: FormState, form: FormData): Promise<FormState> {
  return change(form, async () => {
    const db = getDb();
    const id = idOf(form, "id", "That category no longer exists.");
    const done = await deleteCategory(new DrizzleCategoryRepository(db), id, idOf(form, "moveTo", "Pick another category for its payments."));
    // A type worked out from the old category follows the new one.
    await categoriseTransactions(new DrizzleCategorisationRepository(db));
    return done.payments ? `Deleted ${done.name}. Moved ${payments(done.payments)} to ${done.movedTo}.` : `Deleted ${done.name}.`;
  });
}

const GONE = "That rule no longer exists.";

/** Deletes a rule, or turns it off or on, and files the payments it touches again. */
export async function changeRule(_prev: FormState, form: FormData): Promise<FormState> {
  return change(form, async () => {
    const db = getDb();
    const rules = new DrizzleRuleRepository(db);
    const id = idOf(form, "id", GONE);
    const action = form.get("do");

    if (action === "on") {
      if (!(await rules.turnOnRule(id))) throw new CategoryError(GONE);
      await categoriseTransactions(new DrizzleCategorisationRepository(db), { redo: true });
      return "The rule is on again.";
    }
    if (action !== "off" && action !== "delete") throw new CategoryError("Couldn't tell what to do with that rule.");

    const released = action === "off" ? await rules.turnOffRule(id) : await rules.deleteRule(id);
    if (!released) throw new CategoryError(GONE);
    await classifyTransactions(new DrizzleClassificationRepository(db));
    await categoriseTransactions(new DrizzleCategorisationRepository(db));
    const toReview = await rules.countInReview(released);
    const done = action === "off" ? "The rule is off." : "Rule deleted.";
    if (released.length === 0) return done;
    return `${done} ${payments(released.length)} filed again${toReview ? `, ${toReview.toLocaleString("en-GB")} of them now on the Review page` : ""}.`;
  });
}
