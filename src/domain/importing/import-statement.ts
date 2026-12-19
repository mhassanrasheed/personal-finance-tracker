import type { ImportRepository } from "./repository";
import type { ImportSummary, ParsedStatement } from "./statement";

/**
 * Stores a parsed bank export. Idempotent at two levels: the exact same file is recognised by its
 * hash and ignored, and individual rows already stored (from an overlapping export) are skipped.
 */
export async function importStatement(statement: ParsedStatement, repo: ImportRepository): Promise<ImportSummary> {
  const base = { format: statement.formatLabel, account: statement.account.displayName, skipped: statement.skipped };
  // Rows stored before countries were kept get theirs now, so importing a file again fills them in.
  const withCountry = statement.transactions.flatMap((t) => (t.merchantCountry ? [{ externalId: t.externalId, merchantCountry: t.merchantCountry }] : []));
  const fillCountries = () => (withCountry.length ? repo.fillMissingCountries(statement.account, withCountry) : Promise.resolve(0));

  if (await repo.hasImportedFile(statement.fileHash)) {
    return { ...base, status: "already_imported", inserted: 0, duplicates: statement.transactions.length, countriesAdded: await fillCountries() };
  }
  const { inserted, duplicates } = await repo.saveImport({
    account: statement.account,
    format: statement.format,
    fileName: statement.fileName,
    fileHash: statement.fileHash,
    transactions: statement.transactions,
  });
  return { ...base, status: "imported", inserted, duplicates, countriesAdded: duplicates > 0 ? await fillCountries() : 0 };
}
