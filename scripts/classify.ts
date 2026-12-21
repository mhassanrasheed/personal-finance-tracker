import { createDatabase, DrizzleCategorisationRepository, DrizzleClassificationRepository, DrizzleTransferRepository } from "../src/data";
import { categoriseTransactions } from "../src/domain/categorisation";
import { classifyTransactions } from "../src/domain/classification";
import { linkTransfers, unpairRemittanceFunding } from "../src/domain/transfers";
import { loadEnv } from "./load-env";

/**
 * Usage: npm run classify            (types new transactions, pairs transfers, then categorises)
 *        npm run classify -- --redo  (re-runs the type and category rules over everything not set by hand)
 * Prints counts per kind only, never transaction details.
 */
loadEnv();
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set. Copy .env.example to .env and fill it in.");

const { db, close } = createDatabase(url);
try {
  const { unpaired } = await unpairRemittanceFunding(new DrizzleTransferRepository(db));
  if (unpaired) console.log(`Unpaired ${unpaired} automatic transfer pair(s) on payments that paid for a remittance.`);
  const report = await classifyTransactions(new DrizzleClassificationRepository(db), { redo: process.argv.includes("--redo") });
  console.log(`Checked ${report.checked} transaction(s); ${report.changed} changed.`);
  for (const [kind, n] of Object.entries(report.byKind).sort((a, b) => b[1] - a[1])) console.log(`  ${kind}: ${n}`);
  const { linked } = await linkTransfers(new DrizzleTransferRepository(db));
  console.log(`Linked ${linked} transfer pair(s) between your accounts.`);
  const cats = await categoriseTransactions(new DrizzleCategorisationRepository(db), { redo: process.argv.includes("--redo") });
  console.log(`Categorised ${cats.checked} transaction(s); ${cats.needsReview} left as Other for review.`);
} finally {
  await close();
}
