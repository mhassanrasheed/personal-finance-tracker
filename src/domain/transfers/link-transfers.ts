import type { KnownNames } from "./evidence";
import { TransferLinkError } from "./manual";
import { matchTransfers, type RejectedPair, type TransferLeg, type TransferPair } from "./match";

/** Port: storage for transfer matching. Implemented in src/data/transfers. */
export interface TransferRepository {
  /** Booked or pending rows (not reversed or replaced) that aren't linked yet. */
  listUnlinked(): Promise<TransferLeg[]>;
  knownNames(): Promise<KnownNames>;
  /** Pairs you said are not one transfer. */
  rejectedPairs(): Promise<RejectedPair[]>;
  /** Saves the links and sets both legs' kind, except kinds set by hand. */
  saveLinks(pairs: TransferPair[]): Promise<void>;
  /**
   * Drops automatic transfer pairs where one side paid for a remittance (LemFi says where that money went),
   * and hands the other side back to be classified again. Pairs you made by hand stay. Returns how many.
   */
  unpairRemittanceFunding(): Promise<number>;
  /**
   * Drops one automatic pair, remembers you said no to it, and hands both sides back to be classified and
   * categorised again (except what you set by hand). False if there is no such automatic pair.
   */
  undoAutoPair(linkId: string): Promise<boolean>;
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
  const [legs, names, rejected] = await Promise.all([repo.listUnlinked(), repo.knownNames(), repo.rejectedPairs()]);
  const pairs = matchTransfers(legs, { names, rejected });
  await repo.saveLinks(pairs);
  return { linked: pairs.length };
}

/** Undoes an automatic pair for good. Classify and categorise afterwards, so both sides are filed for what they are. */
export async function undoAutoPair(repo: Pick<TransferRepository, "undoAutoPair">, linkId: string): Promise<void> {
  if (!(await repo.undoAutoPair(linkId))) throw new TransferLinkError("That pair no longer exists.");
}
