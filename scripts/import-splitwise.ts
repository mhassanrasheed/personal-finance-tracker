import { readFileSync } from "node:fs";
import { createDatabase, DrizzleCategorisationRepository, DrizzleSplitwiseRepository } from "../src/data";
import { categoriseTransactions } from "../src/domain/categorisation";
import { importSplitwise, parseSplitwiseExport, SplitwiseFileError } from "../src/domain/splitwise";
import { loadEnv } from "./load-env";

/** Usage: npm run import:splitwise -- path/to/export.json. Prints counts only, never names or amounts. */
loadEnv();
const [file] = process.argv.slice(2);
if (!file) {
  console.error("Usage: npm run import:splitwise -- path/to/export.json");
  process.exit(1);
}
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set. Copy .env.example to .env and fill it in.");

const { db, close } = createDatabase(url);
try {
  const r = await importSplitwise(new DrizzleSplitwiseRepository(db), parseSplitwiseExport(readFileSync(file, "utf8")));
  // Payments behind new settle-ups belong under Loans, not spending or income.
  await categoriseTransactions(new DrizzleCategorisationRepository(db), { redo: true });
  console.log(`Splitwise: ${r.added} added, ${r.updated} changed, ${r.removed} removed, ${r.unchanged} already stored, ${r.unreadable} unreadable`);
} catch (e) {
  process.exitCode = 1;
  // Database errors can quote the rows, so only say what kind it was.
  console.error(e instanceof SplitwiseFileError ? e.message : `The import failed (${e instanceof Error ? e.name : "unknown error"}). Nothing was saved. Have you run npm run db:setup?`);
} finally {
  await close();
}
