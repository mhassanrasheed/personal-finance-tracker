import { matchTransfers, type TransferLeg, type TransferPair } from "./match";

/** Port: storage for transfer matching. Implemented in src/data/transfers. */
export interface TransferRepository {
  /** Booked or pending rows (not reversed or replaced) that aren't linked yet. */
  listUnlinked(): Promise<TransferLeg[]>;
  /** Saves the links and sets both legs' kind, except kinds set by hand. */
  saveLinks(pairs: TransferPair[]): Promise<void>;
}

/** Finds and stores new transfer pairs. Safe to run any number of times. */
export async function linkTransfers(repo: TransferRepository): Promise<{ linked: number }> {
  const pairs = matchTransfers(await repo.listUnlinked());
  await repo.saveLinks(pairs);
  return { linked: pairs.length };
}
