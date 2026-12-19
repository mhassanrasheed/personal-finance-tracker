"use server";

import { revalidatePath } from "next/cache";
import { DrizzleImportRepository, getDb, readCsvStatement, UnsupportedStatementError } from "@/data";
import { AccountChoiceError, applyAccountChoice, type ImportSummary, importStatement, LiveAccountImportError } from "@/domain/importing";
import { requireSession } from "@/features/auth";
import { postProcess } from "@/features/post-processing";

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

export type ImportState = { ok: true; summary: ImportSummary; fileName: string } | { ok: false; error: string } | null;

export async function importCsv(_prev: ImportState, form: FormData): Promise<ImportState> {
  await requireSession();
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Choose a CSV file to import." };
  if (!/\.csv$/i.test(file.name)) return { ok: false, error: "Only .csv files are supported for now." };
  if (file.size > MAX_UPLOAD_BYTES) return { ok: false, error: "That file is over 5 MB. Export a shorter date range." };

  try {
    const choice = form.get("account");
    const statement = applyAccountChoice(
      readCsvStatement(file.name, new Uint8Array(await file.arrayBuffer())),
      typeof choice === "string" && choice !== "" ? choice : undefined,
    );
    const summary = await importStatement(statement, new DrizzleImportRepository(getDb()));
    await postProcess();
    revalidatePath("/transactions");
    return { ok: true, summary, fileName: statement.fileName };
  } catch (e) {
    if (e instanceof UnsupportedStatementError || e instanceof AccountChoiceError || e instanceof LiveAccountImportError) {
      return { ok: false, error: e.message };
    }
    // Don't echo internal errors (they could include file contents); log a generic line only.
    console.error("CSV import failed:", e instanceof Error ? e.name : "unknown error");
    return { ok: false, error: "The import failed. Nothing was saved. Please try again." };
  }
}
