"use server";

import { revalidatePath } from "next/cache";
import { DrizzleCategorisationRepository, DrizzleClassificationRepository, DrizzleManualTransferRepository, DrizzleTransferRepository, getDb } from "@/data";
import { categoriseTransactions } from "@/domain/categorisation";
import { classifyTransactions } from "@/domain/classification";
import { linkByHand, markOtherSideUntracked, rejectPair, TransferLinkError, undoAutoPair } from "@/domain/transfers";
import { requireSession } from "@/features/auth";

export type TransferActionState = { ok: true; message: string } | { ok: false; error: string } | null;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const id = (form: FormData, name: string) => {
  const v = form.get(name);
  return typeof v === "string" && UUID.test(v) ? v : null;
};

async function run(work: (repo: DrizzleManualTransferRepository) => Promise<unknown>, done: string): Promise<TransferActionState> {
  await requireSession();
  const db = getDb();
  try {
    await work(new DrizzleManualTransferRepository(db));
    // Rows that changed lost their automatic type or category: work them out again.
    await classifyTransactions(new DrizzleClassificationRepository(db));
    await categoriseTransactions(new DrizzleCategorisationRepository(db));
    revalidatePath("/", "layout");
    return { ok: true, message: done };
  } catch (e) {
    if (e instanceof TransferLinkError) return { ok: false, error: e.message };
    console.error("Transfer link failed:", e instanceof Error ? e.name : "unknown error");
    return { ok: false, error: "Couldn't save. Please try again." };
  }
}

/** Links a transfer to its other side. */
export async function linkPair(_prev: TransferActionState, form: FormData): Promise<TransferActionState> {
  const a = id(form, "a");
  const b = id(form, "b");
  if (!a || !b) return { ok: false, error: "One of those transactions no longer exists." };
  return run((repo) => linkByHand(repo, a, b), "Linked.");
}

/** Marks a transfer whose other side is in an account the app doesn't track. */
export async function markUntracked(_prev: TransferActionState, form: FormData): Promise<TransferActionState> {
  const a = id(form, "a");
  if (!a) return { ok: false, error: "That transaction no longer exists." };
  return run((repo) => markOtherSideUntracked(repo, a), "Marked.");
}

/** Removes a link you made. Both rows go back to the unmatched list. */
export async function unlink(_prev: TransferActionState, form: FormData): Promise<TransferActionState> {
  const linkId = id(form, "link");
  if (!linkId) return { ok: false, error: "That link no longer exists." };
  return run(async (repo) => {
    if (!(await repo.removeManualLink(linkId))) throw new TransferLinkError("That link no longer exists.");
  }, "Unlinked.");
}

/** Undoes a pair the app made, and remembers not to make it again. */
export async function undoAuto(_prev: TransferActionState, form: FormData): Promise<TransferActionState> {
  const linkId = id(form, "link");
  if (!linkId) return { ok: false, error: "That pair no longer exists." };
  return run(() => undoAutoPair(new DrizzleTransferRepository(getDb()), linkId), "Undone.");
}

/** Says a suggested pair isn't one transfer. */
export async function notATransfer(_prev: TransferActionState, form: FormData): Promise<TransferActionState> {
  const a = id(form, "a");
  const b = id(form, "b");
  if (!a || !b) return { ok: false, error: "One of those transactions no longer exists." };
  return run((repo) => rejectPair(repo, a, b), "Saved.");
}
