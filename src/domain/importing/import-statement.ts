import type { ImportRepository } from "./repository";
import type { ImportSummary, ParsedStatement } from "./statement";

/**
 * Stores a parsed bank export. Idempotent at two levels: the exact same file is recognised by its
 * hash and ignored, and individual rows already stored (from an overlapping export) are skipped.
 */
export async function importStatement(statement: ParsedStatement, repo: ImportRepository): Promise<ImportSummary> {
  const base = { format: statement.formatLabel, account: statement.account.displayName, skipped: statement.skipped };
  if (await repo.hasImportedFile(statement.fileHash)) {
    return { ...base, status: "already_imported", inserted: 0, duplicates: statement.transactions.length };
  }
  const { inserted, duplicates } = await repo.saveImport({
    account: statement.account,
    format: statement.format,
    fileName: statement.fileName,
    fileHash: statement.fileHash,
    transactions: statement.transactions,
  });
  return { ...base, status: "imported", inserted, duplicates };
}
