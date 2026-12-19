import "server-only";
import { DrizzleClassificationRepository, DrizzleTransferRepository, getDb } from "@/data";
import { classifyTransactions } from "@/domain/classification";
import { linkTransfers } from "@/domain/transfers";

/**
 * Runs after every sync or import: gives new transactions their kind (purchase, transfer, ...),
 * then pairs the two sides of transfers between your own accounts.
 * Never throws: the sync or import already succeeded, and the next run picks up anything missed.
 */
export async function postProcess(): Promise<void> {
  try {
    const db = getDb();
    await classifyTransactions(new DrizzleClassificationRepository(db));
    await linkTransfers(new DrizzleTransferRepository(db));
  } catch (e) {
    console.error("Post-processing failed:", e instanceof Error ? e.name : "unknown error");
  }
}
