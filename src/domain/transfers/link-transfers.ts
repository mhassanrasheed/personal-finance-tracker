import { matchTransfers, type TransferLeg, type TransferPair } from "./match";

/** Port: storage for transfer matching. Implemented in src/data/transfers. */
export interface TransferRepository {
  /** Booked or pending rows (not reversed or replaced) that aren't linked yet. */
  listUnlinked(): Promise<TransferLeg[]>;
  /** Saves the links and sets both legs' kind, except kinds set by hand. */
  saveLinks(pairs: TransferPair[]): Promise<void>;
  /**
   * Drops automatic transfer pairs where one side paid for a remittance (LemFi says where that money went),
   * and hands the other side back to be classified again. Pairs you made by hand stay. Returns how many.
   */
  unpairRemittanceFunding(): Promise<number>;
}

/**
 * Undoes automatic pairs that a remittance contradicts. Run it before classifying, so the freed side is
 * classified again in the same run. Safe to run any number of times.
 */
export async function unpairRemittanceFunding(repo: Pick<TransferRepository, "unpairRemittanceFunding">): Promise<{ unpaired: number }> {
  return { unpaired: await repo.unpairRemittanceFunding() };
}

/** Finds and stores new transfer pairs. Safe to run any number of times. */
export async function linkTransfers(repo: TransferRepository): Promise<{ linked: number }> {
  const pairs = matchTransfers(await repo.listUnlinked());
  await repo.saveLinks(pairs);
  return { linked: pairs.length };
}
