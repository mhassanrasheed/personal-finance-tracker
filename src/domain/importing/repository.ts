import type { StatementAccount, StatementTransaction } from "./statement";

/** Port: storage used by the statement import. Implemented in src/data/importers. */
export interface ImportRepository {
  /** True if a file with this sha256 was imported before. */
  hasImportedFile(fileHash: string): Promise<boolean>;
  /**
   * In one database transaction: find or create the account, record the file, and insert the
   * transactions, skipping any whose (account, external id) already exists.
   */
  saveImport(input: {
    account: StatementAccount;
    format: string;
    fileName: string;
    fileHash: string;
    transactions: StatementTransaction[];
  }): Promise<{ inserted: number; duplicates: number }>;
  /**
   * Adds the shop's country to rows of this account that were stored without one (for example
   * imported before countries were kept). Never creates an account. Returns how many rows changed.
   */
  fillMissingCountries(account: StatementAccount, rows: { externalId: string; merchantCountry: string }[]): Promise<number>;
}
