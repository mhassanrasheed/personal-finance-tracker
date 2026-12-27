import type { TransferRepository } from "./link-transfers";
import { type ManualLeg, type ManualTransferRepository, TRANSFER_KINDS } from "./manual";
import { type MatchContext, matchTransfers, type RejectedPair, type TransferLeg, transferOptions } from "./match";

/**
 * Pairs that fit on amount and date but that nothing else backs up, or where several fit equally well, latest
 * first. Rows already known to be transfers are left out: they are listed with their own suggestions.
 */
export function suggestTransfers(legs: readonly TransferLeg[], context: MatchContext = {}): RejectedPair[] {
  const pairing = new Set(matchTransfers(legs, context).flatMap((p) => [p.outId, p.inId]));
  const open = (l: TransferLeg) => !TRANSFER_KINDS.has(l.kind) && !pairing.has(l.id);
  return transferOptions(legs, context)
    .filter((o) => open(o.out) && open(o.inn))
    .sort((a, b) => b.out.localDate.localeCompare(a.out.localDate) || b.score - a.score)
    .map((o) => ({ outId: o.out.id, inId: o.inn.id }));
}

export interface SuggestedTransfer {
  out: ManualLeg;
  inn: ManualLeg;
}

/** The suggestions with what the Review page shows about each side. */
export async function loadSuggestedTransfers(
  repo: Pick<TransferRepository, "listUnlinked" | "knownNames" | "rejectedPairs">,
  manual: Pick<ManualTransferRepository, "legs">,
): Promise<SuggestedTransfer[]> {
  const [legs, names, rejected] = await Promise.all([repo.listUnlinked(), repo.knownNames(), repo.rejectedPairs()]);
  const pairs = suggestTransfers(legs, { names, rejected });
  if (pairs.length === 0) return [];
  const rows = new Map((await manual.legs([...new Set(pairs.flatMap((p) => [p.outId, p.inId]))])).map((l) => [l.id, l]));
  return pairs.flatMap((p) => {
    const [out, inn] = [rows.get(p.outId), rows.get(p.inId)];
    return out && inn ? [{ out, inn }] : [];
  });
}
