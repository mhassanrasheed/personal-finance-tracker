import type { AccountType, LinkType, TxKind } from "../model/values";

/** One side of a possible transfer: what the matcher needs, nothing more. */
export interface TransferLeg {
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

function score(out: TransferLeg, inn: TransferLeg): number {
  const gap = daysApart(out.localDate, inn.localDate);
  let s = gap === 0 ? 0.85 : gap <= 1 ? 0.8 : gap <= 2 ? 0.7 : 0.6;
  if (TRANSFER_HINT.has(out.kind)) s += 0.1;
  if (TRANSFER_HINT.has(inn.kind)) s += 0.1;
  return Math.min(1, Math.round(s * 100) / 100);
}

/** What the pair is, decided by where the money went. */
export function typeOf(inn: Pick<TransferLeg, "accountType" | "isLiability">): { linkType: LinkType; kind: TxKind } {
  if (inn.accountType === "flex") return { linkType: "flex_repayment", kind: "flex_repayment" };
  if (inn.isLiability || inn.accountType === "credit_card") return { linkType: "card_repayment", kind: "card_repayment" };
  if (inn.accountType === "pot" || inn.accountType === "savings") return { linkType: "savings_transfer", kind: "savings_transfer" };
  return { linkType: "internal_transfer", kind: "internal_transfer" };
}

/**
 * Pairs money leaving one of your accounts with the same amount arriving in another within a few days.
 * Best-scoring pairs are taken first and each row is used once. When two candidates tie for the same
 * row, neither is taken: a wrong link is worse than none.
 */
export function matchTransfers(legs: TransferLeg[]): TransferPair[] {
  const outs = legs.filter((l) => l.amountMinor < 0 && OUT_KINDS.has(l.kind));
  const ins = new Map<string, TransferLeg[]>();
  for (const l of legs) {
    if (l.amountMinor <= 0 || !IN_KINDS.has(l.kind)) continue;
    const key = `${l.currency}:${l.amountMinor}`;
    ins.set(key, [...(ins.get(key) ?? []), l]);
  }

  const options: { out: TransferLeg; inn: TransferLeg; s: number }[] = [];
  for (const out of outs) {
    for (const inn of ins.get(`${out.currency}:${-out.amountMinor}`) ?? []) {
      if (inn.accountId === out.accountId || daysApart(out.localDate, inn.localDate) > MAX_DAYS_APART) continue;
      const s = score(out, inn);
      if (s >= MIN_CONFIDENCE) options.push({ out, inn, s });
    }
  }
  // Highest score first; then the closest dates; ids keep the order stable.
  options.sort(
    (a, b) =>
      b.s - a.s ||
      daysApart(a.out.localDate, a.inn.localDate) - daysApart(b.out.localDate, b.inn.localDate) ||
      a.out.id.localeCompare(b.out.id) ||
      a.inn.id.localeCompare(b.inn.id),
  );

  const used = new Set<string>();
  const pairs: TransferPair[] = [];
  for (const [i, o] of options.entries()) {
    if (used.has(o.out.id) || used.has(o.inn.id)) continue;
    const rival = options.find(
      (p, j) =>
        j !== i &&
        p.s === o.s &&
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
    pairs.push({ outId: o.out.id, inId: o.inn.id, confidence: o.s, ...typeOf(o.inn) });
  }
  return pairs;
}
