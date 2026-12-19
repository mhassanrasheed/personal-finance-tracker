import type { LinkType, TxKind } from "../model/values";
import { type TransferLeg, typeOf } from "./match";

/** A row as the "link by hand" screen needs it. */
export interface ManualLeg extends TransferLeg {
  accountName: string;
  description: string;
  /** Already one side of a link. */
  linked: boolean;
}

export interface ManualLink {
  outId: string;
  /** Null: the other side is in an account the app doesn't track. */
  inId: string | null;
  linkType: LinkType;
  kind: TxKind;
}

export interface LinkSummary {
  linkId: string;
  localDate: string;
  amountMinor: number;
  currency: string;
  fromAccount: string;
  toAccount: string | null;
  description: string;
}

/** Port: storage for links you make by hand. Implemented in src/data/transfers. */
export interface ManualTransferRepository {
  /** Rows not replaced or reversed and not yet linked, oldest first. */
  unlinkedRows(): Promise<ManualLeg[]>;
  legs(ids: string[]): Promise<ManualLeg[]>;
  /** Saves the link as yours and sets both rows' kind as yours; clears automatic categories. */
  saveManualLink(link: ManualLink): Promise<void>;
  recentManualLinks(limit: number): Promise<LinkSummary[]>;
  /** Removes one of your links. Returns false if it wasn't there or wasn't made by you. */
  removeManualLink(linkId: string): Promise<boolean>;
}

export class TransferLinkError extends Error {
  override name = "TransferLinkError";
}

/** Kinds that say "money moving between your accounts", so they should have another side. */
export const TRANSFER_KINDS: ReadonlySet<TxKind> = new Set(["internal_transfer", "savings_transfer", "card_repayment", "flex_repayment"]);
/** Suggestions look this many days either side. */
export const SUGGEST_DAYS = 10;
export const MAX_SUGGESTIONS = 3;

const day = (d: string) => Date.parse(`${d}T00:00:00Z`) / 86_400_000;

export interface UnmatchedTransfer {
  row: ManualLeg;
  /** Same amount the other way, in another account, closest dates first. */
  suggestions: ManualLeg[];
}

/** Transfers with no other side yet, newest first, each with likely partners. */
export async function listUnmatchedTransfers(repo: ManualTransferRepository): Promise<UnmatchedTransfer[]> {
  const rows = (await repo.unlinkedRows()).filter((r) => !r.linked);
  const byAmount = new Map<string, ManualLeg[]>();
  for (const r of rows) {
    const key = `${r.currency}:${r.amountMinor}`;
    byAmount.set(key, [...(byAmount.get(key) ?? []), r]);
  }
  return rows
    .filter((r) => TRANSFER_KINDS.has(r.kind))
    .map((row) => ({
      row,
      suggestions: (byAmount.get(`${row.currency}:${-row.amountMinor}`) ?? [])
        .filter((o) => o.accountId !== row.accountId && Math.abs(day(o.localDate) - day(row.localDate)) <= SUGGEST_DAYS)
        .sort((a, b) => Math.abs(day(a.localDate) - day(row.localDate)) - Math.abs(day(b.localDate) - day(row.localDate)) || a.id.localeCompare(b.id))
        .slice(0, MAX_SUGGESTIONS),
    }))
    .sort((a, b) => b.row.localDate.localeCompare(a.row.localDate) || a.row.id.localeCompare(b.row.id));
}

/** Links two rows as the two sides of one transfer. */
export async function linkByHand(repo: ManualTransferRepository, aId: string, bId: string): Promise<ManualLink> {
  if (aId === bId) throw new TransferLinkError("Pick two different transactions.");
  const legs = await repo.legs([aId, bId]);
  const a = legs.find((l) => l.id === aId);
  const b = legs.find((l) => l.id === bId);
  if (!a || !b) throw new TransferLinkError("One of those transactions no longer exists.");
  if (a.linked || b.linked) throw new TransferLinkError("One of those transactions is already linked.");
  if (a.accountId === b.accountId) throw new TransferLinkError("Both sides are in the same account.");
  if (a.currency !== b.currency || a.amountMinor !== -b.amountMinor || a.amountMinor === 0) {
    throw new TransferLinkError("The two sides must be the same amount, one out and one in.");
  }
  const [out, inn] = a.amountMinor < 0 ? [a, b] : [b, a];
  const { linkType, kind } = typeOf(inn);
  const link: ManualLink = { outId: out.id, inId: inn.id, linkType, kind };
  await repo.saveManualLink(link);
  return link;
}

const ONE_SIDED: Record<string, LinkType> = {
  card_repayment: "card_repayment",
  flex_repayment: "flex_repayment",
  savings_transfer: "savings_transfer",
  internal_transfer: "internal_transfer",
};

/** Marks a transfer whose other side is in an account the app doesn't track, so it stops asking. */
export async function markOtherSideUntracked(repo: ManualTransferRepository, id: string): Promise<ManualLink> {
  const [row] = await repo.legs([id]);
  if (!row) throw new TransferLinkError("That transaction no longer exists.");
  if (row.linked) throw new TransferLinkError("That transaction is already linked.");
  const linkType = ONE_SIDED[row.kind];
  if (!linkType) throw new TransferLinkError("Only transfers between your accounts can be marked like this.");
  const link: ManualLink = { outId: row.id, inId: null, linkType, kind: row.kind };
  await repo.saveManualLink(link);
  return link;
}
