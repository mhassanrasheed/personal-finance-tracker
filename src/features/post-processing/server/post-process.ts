import "server-only";
import { DrizzleClassificationRepository, getDb } from "@/data";
import { classifyTransactions } from "@/domain/classification";

/**
 * Runs after every sync or import: gives new transactions their kind (purchase, transfer, ...).
 * Never throws: the sync or import already succeeded, and the next run picks up anything missed.
 */
export async function postProcess(): Promise<void> {
  try {
    await classifyTransactions(new DrizzleClassificationRepository(getDb()));
  } catch (e) {
    console.error("Post-processing failed:", e instanceof Error ? e.name : "unknown error");
  }
}
