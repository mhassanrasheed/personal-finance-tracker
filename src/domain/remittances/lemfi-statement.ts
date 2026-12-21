import type { RemittancePurpose, TxKind } from "../model/values";
import type { Remittance } from "./remittance";

/**
 * One row of a LemFi account statement (GBP wallet), as read by src/data/importers.
 * LemFi shows two rows for a typical transfer: the top-up from your bank into the wallet,
 * then the money sent from the wallet to Pakistan.
 */
export type LemfiStatementRow =
  | { type: "top_up"; at: string; amountMinor: number; bank: string | null; last4: string | null }
  | { type: "sent"; at: string; amountMinor: number; recipient: string | null }
  | { type: "other"; at: string };

/** A bank payment that could have paid for a LemFi top-up. */
export interface FundingCandidate {
  transactionId: string;
  /** "YYYY-MM-DD". */
  localDate: string;
  /** Positive: what left your account. */
  paidMinor: number;
  accountName: string;
  accountLast4: string | null;
  kind: TxKind;
}

export interface MerchantStats {
  merchantId: string;
  /** Bank payments to this payee tied to a LemFi transfer. */
  linked: number;
  /** All money-out rows to this payee since the first linked one. */
  outgoing: number;
}

export interface ImportedRemittance {
  /** Stable per statement row, so importing the same statement twice adds nothing. */
  reference: string;
  sentOn: string;
  sendAmountMinor: number;
  recipientName: string | null;
  /** Taken from your latest transfer to the same person; "other" until you set one. */
  purpose: RemittancePurpose;
  fundingTransactionId: string | null;
}

/** Port: storage for the LemFi statement import. Implemented in src/data/remittances. */
export interface LemfiImportRepository {
  /** Every recorded transfer, oldest first. */
  existing(): Promise<Pick<Remittance, "sentOn" | "sendAmountMinor" | "feeMinor" | "reference" | "fundingTransactionId" | "recipientName" | "purpose">[]>;
  /** Money-out bank rows between two days (inclusive) not yet tied to a remittance. */
  fundingCandidates(paidMinor: number, fromDay: string, toDay: string): Promise<FundingCandidate[]>;
  /** Saves the transfers and marks each funding payment as a remittance. Returns how many were new. */
  save(rows: readonly ImportedRemittance[]): Promise<number>;
  /** Ties transfers recorded earlier without a bank payment to the one found now, and marks it as a remittance. */
  linkFunding(links: readonly { reference: string; fundingTransactionId: string }[]): Promise<number>;
  merchantStats(): Promise<MerchantStats[]>;
  /** A rule so future payments to this payee are filed as LemFi transfers before any statement arrives. */
  saveLemfiPayeeRule(merchantId: string): Promise<boolean>;
}

export interface LemfiImportReport {
  transfers: number;
  added: number;
  alreadyRecorded: number;
  matched: number;
  /** Transfers recorded on an earlier import whose bank payment was only found now. */
  linkedLater: number;
  /** Payees learned as LemFi, so later payments are picked up straight from the bank. */
  payeesLearned: number;
}

/** A top-up and the transfer it paid for are at most this far apart. */
const TOP_UP_PAIR_MS = 24 * 3_600_000;
/** A bank payment can show up to 3 days before the top-up (pending dates) or a day after. */
const BANK_DAYS_BEFORE = 3;
/** Banks can date the payment a few days after LemFi sends (a weekend, or a payment that posts late). */
const BANK_DAYS_AFTER = 3;
/** Learn a payee as LemFi after this many matches, when most of its payments matched. */
const LEARN_MIN_LINKED = 3;
const LEARN_MIN_SHARE = 0.6;

const ms = (at: string) => Date.parse(`${at}:00Z`);
const dayOf = (at: string) => at.slice(0, 10);
const dayNum = (d: string) => Date.parse(`${d}T00:00:00Z`) / 86_400_000;
const shift = (d: string, days: number) => new Date((dayNum(d) + days) * 86_400_000).toISOString().slice(0, 10);

type TopUp = Extract<LemfiStatementRow, { type: "top_up" }>;
type Sent = Extract<LemfiStatementRow, { type: "sent" }>;

/** Pairs each transfer with the closest unused top-up of the same amount within a day. */
export function pairTopUps(rows: readonly LemfiStatementRow[]): Map<Sent, TopUp> {
  const topUps = rows.filter((r): r is TopUp => r.type === "top_up");
  const used = new Set<TopUp>();
  const pairs = new Map<Sent, TopUp>();
  const sent = rows.filter((r): r is Sent => r.type === "sent").sort((a, b) => a.at.localeCompare(b.at));
  for (const s of sent) {
    let best: TopUp | undefined;
    for (const t of topUps) {
      if (used.has(t) || t.amountMinor !== s.amountMinor) continue;
      const gap = Math.abs(ms(t.at) - ms(s.at));
      if (gap > TOP_UP_PAIR_MS) continue;
      if (!best || gap < Math.abs(ms(best.at) - ms(s.at))) best = t;
    }
    if (best) {
      used.add(best);
      pairs.set(s, best);
    }
  }
  return pairs;
}

/**
 * Picks the bank payment behind a top-up. Prefers the account LemFi names (last 4 digits, then bank name);
 * if it names one and none fits, nothing is picked. Moves between your own accounts are a last resort.
 * Two equally good payments means no pick: a wrong match is worse than none.
 */
export function chooseFunding(day: string, topUp: TopUp | undefined, candidates: readonly FundingCandidate[]): string | null {
  let pool = [...candidates];
  if (topUp?.last4 && pool.some((c) => c.accountLast4)) {
    const byDigits = pool.filter((c) => c.accountLast4 === topUp.last4);
    if (byDigits.length) pool = byDigits;
    else if (topUp.bank) pool = pool.filter((c) => !c.accountLast4 && c.accountName.toLowerCase().includes(topUp.bank!.toLowerCase()));
    else pool = [];
  } else if (topUp?.bank) {
    pool = pool.filter((c) => c.accountName.toLowerCase().includes(topUp.bank!.toLowerCase()));
  }
  const notOwn = pool.filter((c) => c.kind !== "internal_transfer");
  if (notOwn.length) pool = notOwn;
  if (pool.length === 0) return null;
  const distance = (c: FundingCandidate) => Math.abs(dayNum(c.localDate) - dayNum(day));
  pool.sort((a, b) => distance(a) - distance(b));
  if (pool.length > 1 && distance(pool[0]!) === distance(pool[1]!)) return null;
  return pool[0]!.transactionId;
}

/**
 * Imports a LemFi statement: records every transfer sent, ties each to the bank payment that paid
 * for it, and learns the payee name your bank uses for LemFi. Safe to run again with the same or an
 * overlapping statement.
 */
export async function importLemfiStatement(repo: LemfiImportRepository, rows: readonly LemfiStatementRow[]): Promise<LemfiImportReport> {
  const sent = rows.filter((r): r is Sent => r.type === "sent").sort((a, b) => a.at.localeCompare(b.at));
  const pairs = pairTopUps(rows);
  const existing = await repo.existing();
  const knownRefs = new Set(existing.map((e) => e.reference).filter(Boolean));
  // Entered by hand before: same day (give or take one) and same pounds.
  const handEntered = existing.filter((e) => !e.reference?.startsWith(REF_PREFIX));
  const usedHand = new Set<(typeof handEntered)[number]>();
  const usedFunding = new Set(existing.map((e) => e.fundingTransactionId).filter(Boolean));

  const nameKey = (n: string | null) => n?.trim().toLowerCase() || null;
  const purposeByRecipient = new Map<string, RemittancePurpose>();
  for (const e of existing) {
    const key = nameKey(e.recipientName);
    if (key) purposeByRecipient.set(key, e.purpose);
  }
  const purposeFor = (name: string | null) => purposeByRecipient.get(nameKey(name) ?? "") ?? "other";

  const unlinked = new Set(existing.filter((e) => e.reference?.startsWith(REF_PREFIX) && !e.fundingTransactionId).map((e) => e.reference!));
  const findFunding = async (s: Sent) => {
    const topUp = pairs.get(s);
    const fundDay = topUp ? dayOf(topUp.at) : dayOf(s.at);
    const candidates = (await repo.fundingCandidates(s.amountMinor, shift(fundDay, -BANK_DAYS_BEFORE), shift(fundDay, BANK_DAYS_AFTER))).filter(
      (c) => !usedFunding.has(c.transactionId),
    );
    const id = chooseFunding(fundDay, topUp, candidates);
    if (id) usedFunding.add(id);
    return id;
  };

  const seen = new Map<string, number>();
  const toSave: ImportedRemittance[] = [];
  const links: { reference: string; fundingTransactionId: string }[] = [];
  let alreadyRecorded = 0;
  for (const s of sent) {
    const base = `${REF_PREFIX}${s.at}:${s.amountMinor}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    const reference = n === 1 ? base : `${base}#${n}`;
    const day = dayOf(s.at);
    if (knownRefs.has(reference)) {
      alreadyRecorded += 1;
      // Recorded before without its bank payment (not imported yet, or dated outside the window then): look again.
      if (unlinked.has(reference)) {
        const fundingTransactionId = await findFunding(s);
        if (fundingTransactionId) links.push({ reference, fundingTransactionId });
      }
      continue;
    }
    const hand = handEntered.find(
      (e) => !usedHand.has(e) && Math.abs(dayNum(e.sentOn) - dayNum(day)) <= 1 && (e.sendAmountMinor === s.amountMinor || e.sendAmountMinor + e.feeMinor === s.amountMinor),
    );
    if (hand) {
      usedHand.add(hand);
      alreadyRecorded += 1;
      continue;
    }
    const fundingTransactionId = await findFunding(s);
    toSave.push({ reference, sentOn: day, sendAmountMinor: s.amountMinor, recipientName: s.recipient, purpose: purposeFor(s.recipient), fundingTransactionId });
  }

  const added = toSave.length ? await repo.save(toSave) : 0;
  const linkedLater = links.length ? await repo.linkFunding(links) : 0;
  let payeesLearned = 0;
  for (const m of await repo.merchantStats()) {
    if (m.linked >= LEARN_MIN_LINKED && m.linked / Math.max(m.outgoing, 1) >= LEARN_MIN_SHARE && (await repo.saveLemfiPayeeRule(m.merchantId))) payeesLearned += 1;
  }
  return {
    transfers: sent.length,
    added,
    alreadyRecorded,
    matched: toSave.filter((r) => r.fundingTransactionId).length,
    linkedLater,
    payeesLearned,
  };
}

/** Marks references made by the statement import (LemFi's statement has no transfer ids). */
export const REF_PREFIX = "statement:";

/** Priority of a payee rule learned from a LemFi statement: after your own rules (10), before AI ones (50). */
export const LEMFI_RULE_PRIORITY = 40;
