import { createDatabase, DrizzleClassificationRepository } from "../src/data";
import { classifyTransactions } from "../src/domain/classification";
import { loadEnv } from "./load-env";

/**
 * Usage: npm run classify            (gives a kind to transactions that have none yet)
 *        npm run classify -- --redo  (re-runs the rules over everything not set by hand)
 * Prints counts per kind only, never transaction details.
 */
loadEnv();
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set. Copy .env.example to .env and fill it in.");

const { db, close } = createDatabase(url);
try {
  const report = await classifyTransactions(new DrizzleClassificationRepository(db), { redo: process.argv.includes("--redo") });
  console.log(`Checked ${report.checked} transaction(s); ${report.changed} changed.`);
  for (const [kind, n] of Object.entries(report.byKind).sort((a, b) => b[1] - a[1])) console.log(`  ${kind}: ${n}`);
} finally {
  await close();
}
