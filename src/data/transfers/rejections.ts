import type { RejectedPair } from "@/domain/transfers";
import type { Database } from "../db/client";
import { transferRejections } from "../db/schema";

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

export const listRejectedPairs = (db: Database): Promise<RejectedPair[]> =>
  db.select({ outId: transferRejections.fromTransactionId, inId: transferRejections.toTransactionId }).from(transferRejections);

export async function saveRejectedPair(db: Database | Tx, { outId, inId }: RejectedPair): Promise<void> {
  await db.insert(transferRejections).values({ fromTransactionId: outId, toTransactionId: inId }).onConflictDoNothing();
}
