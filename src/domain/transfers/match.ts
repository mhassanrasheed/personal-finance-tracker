import type { AccountType, LinkType, TxKind } from "../model/values";
import { evidenceReader, filedElsewhere, type KnownNames, pairIsBelievable } from "./evidence";

/** One side of a transfer. */
export interface TransferSide {
  id: string;
  accountId: string;
  accountType: AccountType;
  isLiability: boolean;
  amountMinor: number;
  currency: string;
  /** "YYYY-MM-DD" (UK day). */
  localDate: string;
  kind: TxKind;
}

/** One side of a possible transfer: what the matcher needs, nothing more. */
export interface TransferLeg extends TransferSide {
  description: string;
  counterparty: string | null;
  /** Top-level category you chose for it. */
  filedByHandAs: string | null;
  /** Top-level category this payee's payments go under, by your shop rule or an AI review answer. */
  usuallyFiledAs: string | null;
}

/** An out and an in that you said are not one transfer. */
export interface RejectedPair {
  outId: string;
  inId: string;
}

export interface MatchContext {
  names?: KnownNames;
  rejected?: readonly RejectedPair[];
}

export interface TransferPair {
  outId: string;
  inId: string;
  linkType: LinkType;
  /** 0 to 1. Pairs below MIN_CONFIDENCE are never made. */
  confidence: number;
  /** Kind both legs should get. */
  kind: TxKind;
}

/** The two legs can be this many days apart (bank transfers can take a day or two; cards a little longer). */
export const MAX_DAYS_APART = 3;
export const MIN_CONFIDENCE = 0.7;

/** Kinds that can be one side of a transfer. Purchases, bills and refunds never are. */
const OUT_KINDS = new Set<TxKind>(["internal_transfer", "bank_transfer_out", "standing_order", "card_repayment", "flex_repayment", "other"]);
const IN_KINDS = new Set<TxKind>(["internal_transfer", "income", "card_repayment", "flex_repayment", "other"]);
/** Kinds that already say "this is money moving between your accounts". */
const TRANSFER_HINT = new Set<TxKind>(["internal_transfer", "card_repayment", "flex_repayment"]);

const DAY_MS = 86_400_000;
const daysApart = (a: string, b: string) => Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / DAY_MS;

function score(out: TransferSide, inn: TransferSide): number {
  const gap = daysApart(out.localDate, inn.localDate);
  let s = gap === 0 ? 0.85 : gap <= 1 ? 0.8 : gap <= 2 ? 0.7 : 0.6;
  if (TRANSFER_HINT.has(out.kind)) s += 0.1;
  if (TRANSFER_HINT.has(inn.kind)) s += 0.1;
  return Math.min(1, Math.round(s * 100) / 100);
}

/** What the pair is, decided by where the money went. */
export function typeOf(inn: Pick<TransferSide, "accountType" | "isLiability">): { linkType: LinkType; kind: TxKind } {
  if (inn.accountType === "flex") return { linkType: "flex_repayment", kind: "flex_repayment" };
  if (inn.isLiability || inn.accountType === "credit_card") return { linkType: "card_repayment", kind: "card_repayment" };
  if (inn.accountType === "pot" || inn.accountType === "savings") return { linkType: "savings_transfer", kind: "savings_transfer" };
  return { linkType: "internal_transfer", kind: "internal_transfer" };
}

export interface Option {
  out: TransferLeg;
  inn: TransferLeg;
  score: number;
  /** Something besides the amount and date says it was a move between your accounts. */
  believable: boolean;
}

/** Every out and in that fit on amount and date, best first. Leaves out what you filed or said otherwise. */
export function transferOptions(legs: readonly TransferLeg[], { names = { own: [], people: [] }, rejected = [] }: MatchContext = {}): Option[] {
  const evidence = evidenceReader(names);
  const said = new Set(rejected.map((r) => `${r.outId}:${r.inId}`));
  const free = legs.filter((l) => !filedElsewhere(l));
  const ins = new Map<string, TransferLeg[]>();
  for (const l of free) {
    if (l.amountMinor <= 0 || !IN_KINDS.has(l.kind)) continue;
    const key = `${l.currency}:${l.amountMinor}`;
    ins.set(key, [...(ins.get(key) ?? []), l]);
  }

  const options: Option[] = [];
  for (const out of free) {
    if (out.amountMinor >= 0 || !OUT_KINDS.has(out.kind)) continue;
    for (const inn of ins.get(`${out.currency}:${-out.amountMinor}`) ?? []) {
      if (inn.accountId === out.accountId || daysApart(out.localDate, inn.localDate) > MAX_DAYS_APART || said.has(`${out.id}:${inn.id}`)) continue;
      const s = score(out, inn);
      if (s >= MIN_CONFIDENCE) options.push({ out, inn, score: s, believable: pairIsBelievable(evidence(out), evidence(inn)) });
    }
  }
  // Highest score first; then the closest dates; ids keep the order stable.
  return options.sort(
    (a, b) =>
      b.score - a.score ||
      daysApart(a.out.localDate, a.inn.localDate) - daysApart(b.out.localDate, b.inn.localDate) ||
      a.out.id.localeCompare(b.out.id) ||
      a.inn.id.localeCompare(b.inn.id),
  );
}

/**
 * Pairs money leaving one of your accounts with the same amount arriving in another within a few days, when
 * something says it was a move between them (see evidence.ts). Best-scoring pairs are taken first and each row
 * is used once. When two candidates tie for the same row, neither is taken: a wrong link is worse than none.
 */
export function matchTransfers(legs: readonly TransferLeg[], context: MatchContext = {}): TransferPair[] {
  const options = transferOptions(legs, context).filter((o) => o.believable);

  const used = new Set<string>();
  const pairs: TransferPair[] = [];
  for (const [i, o] of options.entries()) {
    if (used.has(o.out.id) || used.has(o.inn.id)) continue;
    const rival = options.find(
      (p, j) =>
        j !== i &&
        p.score === o.score &&
        daysApart(p.out.localDate, p.inn.localDate) === daysApart(o.out.localDate, o.inn.localDate) &&
        !used.has(p.out.id) &&
        !used.has(p.inn.id) &&
        (p.out.id === o.out.id) !== (p.inn.id === o.inn.id),
    );
    if (rival) {
      // Ambiguous: leave both rows for you to link by hand.
      used.add(o.out.id).add(o.inn.id).add(rival.out.id).add(rival.inn.id);
      continue;
    }
    used.add(o.out.id).add(o.inn.id);
    pairs.push({ outId: o.out.id, inId: o.inn.id, confidence: o.score, ...typeOf(o.inn) });
  }
  return pairs;
}
