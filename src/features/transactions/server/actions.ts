"use server";

import { revalidatePath } from "next/cache";
import { DrizzleTransactionQueryRepository, getDb } from "@/data";
import { NoteError, parseNote } from "@/domain/transactions";
import { requireSession } from "@/features/auth";

export type NoteState = { ok: true; message: string } | { ok: false; error: string } | null;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Saves your note on a payment. An empty one removes it. */
export async function saveNote(_prev: NoteState, form: FormData): Promise<NoteState> {
  await requireSession();
  const id = form.get("transactionId");
  if (typeof id !== "string" || !UUID.test(id)) return { ok: false, error: "That transaction no longer exists." };
  try {
    const note = parseNote(form.get("note"));
    if (!(await new DrizzleTransactionQueryRepository(getDb()).saveNote(id, note))) return { ok: false, error: "That transaction no longer exists." };
    // Loans shows notes too.
    revalidatePath("/", "layout");
    return { ok: true, message: note ? "Saved." : "Removed." };
  } catch (e) {
    if (e instanceof NoteError) return { ok: false, error: e.message };
    console.error("Note save failed:", e instanceof Error ? e.name : "unknown error");
    return { ok: false, error: "Couldn't save. Please try again." };
  }
}
