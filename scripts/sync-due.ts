import {
  adapterFor,
  createDatabase,
  DrizzleCategorisationRepository,
  DrizzleClassificationRepository,
  DrizzleTransferRepository,
  DrizzleScheduleRepository,
  DrizzleSyncRepository,
  EncryptedCredentialStore,
  masterKeyFromEnv,
} from "../src/data";
import { classifyTransactions } from "../src/domain/classification";
import { linkTransfers, unpairRemittanceFunding } from "../src/domain/transfers";
import { categoriseTransactions } from "../src/domain/categorisation";
import { runDueSyncs } from "../src/domain/scheduling";
import { loadEnv } from "./load-env";

/** Usage: npm run sync:due  (syncs every connection that is due, then exits; handy for cron). */
loadEnv();
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set. Copy .env.example to .env and fill it in.");

const { db, close } = createDatabase(url);
try {
  const syncRepo = new DrizzleSyncRepository(db);
  const credentials = new EncryptedCredentialStore(db, masterKeyFromEnv());
  const report = await runDueSyncs({
    schedules: new DrizzleScheduleRepository(db),
    syncDepsFor: (integration) => {
      const adapter = adapterFor(integration);
      return adapter ? { repo: syncRepo, credentials, adapter } : null;
    },
  });
  console.log(`Checked ${report.checked} connection(s); synced ${report.results.length}.`);
  for (const r of report.results) console.log(`- ${r.status}`);
  await unpairRemittanceFunding(new DrizzleTransferRepository(db));
  await classifyTransactions(new DrizzleClassificationRepository(db));
  await linkTransfers(new DrizzleTransferRepository(db));
  await categoriseTransactions(new DrizzleCategorisationRepository(db));
} finally {
  await close();
}
