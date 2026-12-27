import "server-only";
import { DrizzleManualTransferRepository, DrizzleTransferRepository, getDb } from "@/data";
import { listUnmatchedTransfers, loadSuggestedTransfers } from "@/domain/transfers";
import { requireSession } from "@/features/auth";

const RECENT_LINKS = 10;
const REJECTED_SHOWN = 20;
/** Enough for years of transfers; the least certain come first. */
const AUTO_LINKS = 200;

export async function loadTransfersToCheck() {
  await requireSession();
  const db = getDb();
  const repo = new DrizzleManualTransferRepository(db);
  const [unmatched, suggested, recent, automatic, rejected] = await Promise.all([
    listUnmatchedTransfers(repo),
    loadSuggestedTransfers(new DrizzleTransferRepository(db), repo),
    repo.recentManualLinks(RECENT_LINKS),
    repo.autoLinks(AUTO_LINKS),
    repo.rejectedLinks(REJECTED_SHOWN),
  ]);
  return { unmatched, suggested, recent, automatic, rejected };
}
