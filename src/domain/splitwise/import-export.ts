import { type SplitwiseExpense, type SplitwiseExport, SplitwiseFileError } from "./export-file";

/** Port: storage for what Splitwise says. Implemented in src/data/splitwise. */
export interface SplitwiseRepository {
  /** Every expense stored so far; none is without both shares and a bill. */
  stored(): Promise<SplitwiseExpense[]>;
  /** Replaces what is stored for these expenses, all or nothing. No shares and no bill means the expense goes. */
  replace(expenses: SplitwiseExpense[]): Promise<void>;
}

/** Counts of expenses and settle-ups. */
export interface SplitwiseImportReport {
  added: number;
  updated: number;
  removed: number;
  unchanged: number;
  unreadable: number;
}

const signature = ({ shares, bill }: Pick<SplitwiseExpense, "shares" | "bill">) =>
  JSON.stringify([
    bill,
    [...shares]
      .sort((a, b) => a.friendId - b.friendId)
      .map((s) => [s.friendId, s.friendName, s.date, s.amountMinor, s.currency, s.description, s.isPayment, s.wholeCost]),
  ]);

/**
 * Brings stored expenses in line with an export, by Splitwise's own ids: new ones are added, edited ones
 * changed and deleted ones removed. Importing a file again does nothing, and an older file never undoes a
 * newer edit.
 */
const isEmpty = (e: SplitwiseExpense) => e.shares.length === 0 && e.bill === null;

export async function importSplitwise(repo: SplitwiseRepository, file: SplitwiseExport): Promise<SplitwiseImportReport> {
  if (file.expenses.length === 0) throw new SplitwiseFileError("No expenses could be read from this file.");
  const stored = new Map((await repo.stored()).map((e) => [e.id, e]));
  const report: SplitwiseImportReport = { added: 0, updated: 0, removed: 0, unchanged: 0, unreadable: file.unreadable };
  const changed: SplitwiseExpense[] = [];
  for (const e of file.expenses) {
    const old = stored.get(e.id);
    if (!old && isEmpty(e)) continue;
    if (old && (old.updatedAt > e.updatedAt || signature(old) === signature(e))) {
      report.unchanged += 1;
      continue;
    }
    report[!old ? "added" : isEmpty(e) ? "removed" : "updated"] += 1;
    changed.push(e);
  }
  if (changed.length) await repo.replace(changed);
  return report;
}
