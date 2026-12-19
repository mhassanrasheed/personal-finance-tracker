import "server-only";
import { DrizzleManualTransferRepository, getDb } from "@/data";
import { listUnmatchedTransfers } from "@/domain/transfers";
import { requireSession } from "@/features/auth";

const RECENT_LINKS = 10;

export async function loadUnmatchedTransfers() {
  await requireSession();
  const repo = new DrizzleManualTransferRepository(getDb());
  const [unmatched, recent] = await Promise.all([listUnmatchedTransfers(repo), repo.recentManualLinks(RECENT_LINKS)]);
  return { unmatched, recent };
}
