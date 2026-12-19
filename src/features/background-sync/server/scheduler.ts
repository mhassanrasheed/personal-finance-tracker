import "server-only";
import { adapterFor, DrizzleScheduleRepository, DrizzleSyncRepository, EncryptedCredentialStore, getDb, masterKeyFromEnv } from "@/data";
import { type DueSyncReport, runDueSyncs } from "@/domain/scheduling";
import { postProcess } from "@/features/post-processing";

/** How often the server checks for connections that are due. Each one has its own interval. */
const CHECK_EVERY_MS = 15 * 60 * 1000;
/** Wait after startup before the first check, so the server is up first. */
const FIRST_CHECK_AFTER_MS = 30 * 1000;

/** Syncs every connection that is due now. Used by the timer and by `npm run sync:due`. */
export async function syncDueConnections(): Promise<DueSyncReport> {
  const db = getDb();
  const syncRepo = new DrizzleSyncRepository(db);
  const credentials = new EncryptedCredentialStore(db, masterKeyFromEnv());
  return runDueSyncs({
    schedules: new DrizzleScheduleRepository(db),
    syncDepsFor: (integration) => {
      const adapter = adapterFor(integration);
      return adapter ? { repo: syncRepo, credentials, adapter } : null;
    },
  });
}

const STARTED = Symbol.for("finance-tracker.background-sync");
type GlobalWithFlag = typeof globalThis & { [STARTED]?: boolean };

/**
 * Starts the in-process timer. Missed runs (laptop asleep or app closed) are caught up on the
 * first check, because "due" is worked out from the last sync time, not from a clock schedule.
 * Set BACKGROUND_SYNC=off in .env to turn it off.
 */
export function startBackgroundSync(): void {
  if (process.env.BACKGROUND_SYNC === "off") return;
  const g = globalThis as GlobalWithFlag;
  if (g[STARTED]) return;
  g[STARTED] = true;

  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const report = await syncDueConnections();
      // Also picks up rows from before classification existed, on the first check after start.
      await postProcess();
      if (report.results.length > 0) {
        const summary = report.results.map((r) => r.status).join(", ");
        console.log(`Background sync: ${report.results.length} connection(s) synced (${summary}).`);
      }
    } catch (e) {
      console.error("Background sync check failed:", e instanceof Error ? e.name : "unknown error");
    } finally {
      running = false;
    }
  };
  setTimeout(() => {
    void tick();
    setInterval(() => void tick(), CHECK_EVERY_MS).unref();
  }, FIRST_CHECK_AFTER_MS).unref();
}
