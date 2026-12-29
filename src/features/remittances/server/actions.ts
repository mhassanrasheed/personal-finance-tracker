"use server";

import { revalidatePath } from "next/cache";
import { DrizzleCategorisationRepository, DrizzleLemfiImportRepository, DrizzleRemittanceRepository, getDb, readLemfiStatement, UnsupportedStatementError } from "@/data";
import { categoriseTransactions } from "@/domain/categorisation";
import { todayUk } from "@/domain/importing";
import { editRemittance, FillError, fillRemittances, importLemfiStatement, isRemittancePurpose, parseRemittanceInput, recordRemittance, RemittanceInputError, tieRefunds } from "@/domain/remittances";
import { requireSession } from "@/features/auth";

export type RemittanceFormState = { ok: true; message: string } | { ok: false; error: string } | null;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function addRemittance(_prev: RemittanceFormState, form: FormData): Promise<RemittanceFormState> {
  await requireSession();
  try {
    const fields = Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string"));
    if (fields.fundingTransactionId && !UUID.test(String(fields.fundingTransactionId))) return { ok: false, error: "That bank payment no longer exists." };
    const repo = new DrizzleRemittanceRepository(getDb());
    const { linked } = await recordRemittance(repo, parseRemittanceInput(fields, todayUk()));
    await tieRefunds(repo);
    revalidatePath("/", "layout");
    return { ok: true, message: linked ? "Saved, and matched to its bank payment." : "Saved. No matching bank payment was found, which is fine." };
  } catch (e) {
    if (e instanceof RemittanceInputError) return { ok: false, error: e.message };
    console.error("Remittance save failed:", e instanceof Error ? e.name : "unknown error");
    return { ok: false, error: "Couldn't save. Please try again." };
  }
}

/** Changes a transfer already recorded; its bank payment, purpose and import reference stay. */
export async function editTransfer(_prev: RemittanceFormState, form: FormData): Promise<RemittanceFormState> {
  await requireSession();
  const id = form.get("id");
  if (typeof id !== "string" || !UUID.test(id)) return { ok: false, error: "That transfer no longer exists." };
  try {
    const repo = new DrizzleRemittanceRepository(getDb());
    const { linkedNow } = await editRemittance(repo, id, Object.fromEntries(form.entries()), todayUk());
    await tieRefunds(repo); // the amount or day may have changed
    revalidatePath("/", "layout");
    return { ok: true, message: linkedNow ? "Saved, and matched to its bank payment." : "Saved." };
  } catch (e) {
    if (e instanceof RemittanceInputError) return { ok: false, error: e.message };
    console.error("Remittance edit failed:", e instanceof Error ? e.name : "unknown error");
    return { ok: false, error: "Couldn't save. Please try again." };
  }
}

/** `rows` says what is wrong with each transfer, by id. */
export type FillState = { ok: true; message: string } | { ok: false; error: string; rows?: Record<string, string> } | null;

/** Saves the rupees and fees typed on the "Enter rupees received" page. */
export async function saveRupees(_prev: FillState, form: FormData): Promise<FillState> {
  await requireSession();
  const text = (name: string) => {
    const v = form.get(name);
    return typeof v === "string" ? v : "";
  };
  const ids = [...form.keys()].filter((k) => k.startsWith("received:")).map((k) => k.slice("received:".length));
  try {
    const entries = ids.filter((id) => UUID.test(id)).map((id) => ({ id, received: text(`received:${id}`), fee: text(`fee:${id}`) }));
    const saved = await fillRemittances(new DrizzleRemittanceRepository(getDb()), entries, todayUk());
    if (saved === 0) return { ok: false, error: "Nothing to save yet. Enter the rupees for at least one transfer." };
    revalidatePath("/", "layout");
    return { ok: true, message: `Saved ${plural(saved, "transfer")}.` };
  } catch (e) {
    if (e instanceof FillError) return { ok: false, error: `Nothing saved yet: ${plural(Object.keys(e.rows).length, "row needs", "rows need")} another look.`, rows: e.rows };
    console.error("Saving rupees failed:", e instanceof Error ? e.name : "unknown error");
    return { ok: false, error: "Couldn't save. Please try again." };
  }
}

export type ChangePurposeState = { ok: true; message: string } | { ok: false; error: string } | null;

/** Sets a transfer's purpose; with "every transfer to this person", later imports follow it too. */
export async function changePurpose(_prev: ChangePurposeState, form: FormData): Promise<ChangePurposeState> {
  await requireSession();
  const id = form.get("id");
  const purpose = form.get("purpose");
  if (typeof id !== "string" || !UUID.test(id) || !isRemittancePurpose(purpose)) return { ok: false, error: "Pick a purpose." };
  const repo = new DrizzleRemittanceRepository(getDb());
  const changed = await repo.setPurpose(id, purpose, form.get("sameRecipient") === "on");
  if (changed === 0) return { ok: false, error: "That transfer no longer exists." };
  await tieRefunds(repo); // money back follows its transfer's purpose
  revalidatePath("/", "layout");
  return { ok: true, message: changed === 1 ? "Saved." : `Saved for ${changed} transfers.` };
}

export async function deleteRemittance(form: FormData): Promise<void> {
  await requireSession();
  const id = form.get("id");
  if (typeof id === "string" && UUID.test(id)) {
    const repo = new DrizzleRemittanceRepository(getDb());
    await repo.remove(id);
    await tieRefunds(repo);
  }
  revalidatePath("/", "layout");
}

const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;

export type LemfiImportState = { ok: true; message: string } | { ok: false; error: string } | null;

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Imports a LemFi account statement, then re-files rows so learned LemFi payees take effect. */
export async function importLemfi(_prev: LemfiImportState, form: FormData): Promise<LemfiImportState> {
  await requireSession();
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Choose the LemFi statement (CSV)." };
  if (!/\.csv$/i.test(file.name)) return { ok: false, error: "Choose the CSV version of the statement." };
  if (file.size > MAX_UPLOAD_BYTES) return { ok: false, error: "That file is over 2 MB. Export a shorter date range." };
  try {
    const db = getDb();
    const rows = readLemfiStatement(new Uint8Array(await file.arrayBuffer()));
    const report = await importLemfiStatement(new DrizzleLemfiImportRepository(db), rows);
    if (report.payeesLearned > 0) await categoriseTransactions(new DrizzleCategorisationRepository(db), { redo: true });
    else await tieRefunds(new DrizzleRemittanceRepository(db));
    revalidatePath("/", "layout");
    if (report.transfers === 0) return { ok: true, message: "No transfers in this statement." };
    const later = report.linkedLater ? `${report.linkedLater} recorded before ${report.linkedLater === 1 ? "is" : "are"} now matched to a bank payment.` : "";
    if (report.added === 0) return { ok: true, message: [`Nothing new: all ${plural(report.transfers, "transfer")} in this statement were already recorded.`, later].filter(Boolean).join(" ") };
    const parts = [
      `Added ${plural(report.added, "transfer")}, ${report.matched} matched to a bank payment.`,
      report.alreadyRecorded ? `${report.alreadyRecorded} were already recorded.` : "",
      later,
      report.payeesLearned ? "Future LemFi payments from your bank will be picked up automatically." : "",
    ];
    return { ok: true, message: parts.filter(Boolean).join(" ") };
  } catch (e) {
    if (e instanceof UnsupportedStatementError) return { ok: false, error: e.message };
    console.error("LemFi import failed:", e instanceof Error ? e.name : "unknown error");
    return { ok: false, error: "The import failed. Nothing was saved. Please try again." };
  }
}
