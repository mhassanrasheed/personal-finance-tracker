import "server-only";
import { DrizzleCategorisationRepository, DrizzleClassificationRepository, DrizzleTransferRepository, getDb } from "@/data";
import { categoriseTransactions } from "@/domain/categorisation";
import { classifyTransactions } from "@/domain/classification";
import { linkTransfers, unpairRemittanceFunding } from "@/domain/transfers";
import { setPostProcessingFailed } from "./status";

/**
 * Runs after every sync or import: gives new transactions their kind (purchase, transfer, ...),
 * pairs the two sides of transfers between your own accounts, then gives each row a category.
 * Never throws: the sync or import already succeeded, and the next run picks up anything missed.
 * Until then the Overview says so.
 */
export async function postProcess(): Promise<void> {
  try {
    const db = getDb();
    await unpairRemittanceFunding(new DrizzleTransferRepository(db));
    await classifyTransactions(new DrizzleClassificationRepository(db));
    await linkTransfers(new DrizzleTransferRepository(db));
    await categoriseTransactions(new DrizzleCategorisationRepository(db));
    setPostProcessingFailed(false);
  } catch (e) {
    setPostProcessingFailed(true);
    console.error("Post-processing failed:", e instanceof Error ? e.name : "unknown error");
  }
}
