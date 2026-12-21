import { readFileSync } from "node:fs";
import { createDatabase, DrizzleCategorisationRepository, DrizzleClassificationRepository, DrizzleTransferRepository, DrizzleImportRepository, readCsvStatement, UnsupportedStatementError } from "../src/data";
import { classifyTransactions } from "../src/domain/classification";
import { linkTransfers, unpairRemittanceFunding } from "../src/domain/transfers";
import { categoriseTransactions } from "../src/domain/categorisation";
import { importStatement } from "../src/domain/importing";
import { loadEnv } from "./load-env";

/** Usage: npm run import -- path/to/export.csv [more.csv ...] */
loadEnv();
const files = process.argv.slice(2);
if (files.length === 0) {
  console.error("Usage: npm run import -- path/to/export.csv");
  process.exit(1);
}
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set. Copy .env.example to .env and fill it in.");

const { db, close } = createDatabase(url);
let failed = false;
try {
  const repo = new DrizzleImportRepository(db);
  for (const file of files) {
    try {
      const s = await importStatement(readCsvStatement(file, readFileSync(file)), repo);
      const status = s.status === "already_imported" ? "already imported, nothing to do" : `${s.inserted} new, ${s.duplicates} already stored`;
      console.log(`${file}: ${s.format} -> ${s.account}: ${status}`);
      for (const k of s.skipped) console.log(`  skipped line ${k.line}: ${k.reason}`);
    } catch (e) {
      failed = true;
      console.error(`${file}: ${e instanceof UnsupportedStatementError ? e.message : "failed"}`);
      if (!(e instanceof UnsupportedStatementError)) console.error(e);
    }
  }
  await unpairRemittanceFunding(new DrizzleTransferRepository(db));
  await classifyTransactions(new DrizzleClassificationRepository(db));
  await linkTransfers(new DrizzleTransferRepository(db));
  await categoriseTransactions(new DrizzleCategorisationRepository(db));
} finally {
  await close();
}
process.exit(failed ? 1 : 0);
