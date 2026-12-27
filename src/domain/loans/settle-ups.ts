import type { LoanType } from "../model/values";
import type { LoanEntry } from "./entry";
import { buildLedger, type ClaimedName, HOME_CURRENCY, type LoanPerson, personIdOf, type SavedPerson } from "./ledger";
import { LoanInputError, mergePeople } from "./manage";
import { daysApart, MATCH_DAYS } from "./match-days";
import type { LoanRepository } from "./repository";

/** Where each kind of loan payment is filed. */
export const LOAN_TYPE_CATEGORY: Record<LoanType, string> = {
  lent: "loans.lent",
  paid_back: "loans.paid-back-to-you",
  borrowed: "loans.borrowed",
  repaying: "loans.repaying",
};

/** A bank payment that isn't under Loans but could be one: a transfer to or from someone, not filed by hand. */
export interface OpenPayment {
  id: string;
  date: string;
  /** Signed: money out is negative. */
  amountMinor: number;
  currency: string;
  /** Who it was with, named the way the loans ledger names bank payments. */
  name: string;
  description: string;
  account: string;
  categoryId: string | null;
  /** Nothing you said decided its category: no shop rule, AI review answer or type set by hand. */
  automatic: boolean;
  needsReview: boolean;
}

export interface SettleUpInput {
  /** What the loans ledger is built from. */
  entries: readonly LoanEntry[];
  people: readonly SavedPerson[];
  claimed: readonly ClaimedName[];
  payments: readonly OpenPayment[];
}

export interface SettleUpMatch {
  paymentId: string;
  type: LoanType;
}

export interface LoanSuggestion {
  payment: OpenPayment;
  /** Splitwise has a settle-up like it, or it is only with someone you know from Loans. */
  reason: "settle_up" | "known_person";
  /** Who it may have been with, and what it would be. */
  options: { personId: string; personName: string; type: LoanType }[];
}

const isOut = (p: OpenPayment) => p.amountMinor < 0;

/** What a payment with someone most likely was, from who owes whom before it is counted. */
function likelyType(p: OpenPayment, person: LoanPerson): LoanType {
  const balance = person.balances.find((b) => b.currency === p.currency)?.balanceMinor ?? 0;
  if (isOut(p)) return balance < 0 ? "repaying" : "lent";
  return balance > 0 ? "paid_back" : "borrowed";
}

/**
 * Finds the bank payment behind each Splitwise settle-up that has none yet. Your share of a bill someone else
 * paid is already spending, so paying them back must not be spending again, nor being paid back income.
 *
 * Decides only when it is certain: one payment to that person, of that amount, the same way, within a few
 * days, that nothing you said has filed, and no second settle-up it could be. Everything else is a suggestion.
 */
export function matchSettleUps({ entries, people, claimed, payments }: SettleUpInput): { matched: SettleUpMatch[]; suggestions: LoanSuggestion[] } {
  const ledger = buildLedger(entries, people, claimed);
  const idOf = personIdOf(people, claimed);
  const known = new Map(ledger.map((p) => [p.id, p]));

  // Settle-ups still on their own in the ledger: the others already have their payment.
  const pairs = ledger.flatMap((person) =>
    person.entries
      .filter((e) => e.source === "splitwise" && (e.type === "repaying" || e.type === "paid_back"))
      .flatMap((settleUp) =>
        payments
          .filter(
            (p) =>
              p.currency === settleUp.currency &&
              Math.abs(p.amountMinor) === settleUp.amountMinor &&
              isOut(p) === (settleUp.type === "repaying") &&
              daysApart(p.date, settleUp.date) <= MATCH_DAYS,
          )
          .map((payment) => ({ payment, settleUp, person, named: idOf(payment.name) === person.id })),
      ),
  );
  const named = pairs.filter((p) => p.named);
  const only = (list: typeof pairs, same: (p: (typeof pairs)[number]) => boolean) => list.filter(same).length === 1;
  const sure = named.filter((p) => p.payment.automatic && only(named, (q) => q.payment === p.payment) && only(named, (q) => q.settleUp === p.settleUp));

  const matchedPayments = new Set(sure.map((p) => p.payment));
  const matchedSettleUps = new Set(sure.map((p) => p.settleUp));
  const suggestions = new Map<OpenPayment, LoanSuggestion>();
  for (const { payment, settleUp, person, named: isNamed } of pairs) {
    if (matchedPayments.has(payment) || matchedSettleUps.has(settleUp)) continue;
    // It names another person you know, so it wasn't this one.
    if (!isNamed && known.has(idOf(payment.name))) continue;
    const s: LoanSuggestion = suggestions.get(payment) ?? { payment, reason: "settle_up", options: [] };
    if (!s.options.some((o) => o.personId === person.id)) s.options.push({ personId: person.id, personName: person.name, type: settleUp.type });
    suggestions.set(payment, s);
  }
  for (const payment of payments) {
    const person = known.get(idOf(payment.name));
    if (!person || !payment.automatic || payment.currency !== HOME_CURRENCY || matchedPayments.has(payment) || suggestions.has(payment)) continue;
    suggestions.set(payment, { payment, reason: "known_person", options: [{ personId: person.id, personName: person.name, type: likelyType(payment, person) }] });
  }
  return {
    matched: sure.map((p) => ({ paymentId: p.payment.id, type: p.settleUp.type })),
    suggestions: [...suggestions.values()].sort((a, b) => b.payment.date.localeCompare(a.payment.date) || a.payment.id.localeCompare(b.payment.id)),
  };
}

/** Port: storage for matching settle-ups. Implemented in src/data/loans. */
export interface SettleUpRepository {
  loanRecords(): Promise<Omit<SettleUpInput, "payments">>;
  openPayments(): Promise<OpenPayment[]>;
  /** Files payments under their loan category automatically. Never over a category you or an AI review set. */
  fileAsLoans(matches: SettleUpMatch[]): Promise<void>;
  categoryId(slug: string): Promise<string | null>;
}

type SettleUpReader = Pick<SettleUpRepository, "loanRecords" | "openPayments">;
const match = async (repo: SettleUpReader) => {
  const [records, payments] = await Promise.all([repo.loanRecords(), repo.openPayments()]);
  return matchSettleUps({ ...records, payments });
};

/** Files payments that certainly were settle-ups under Loans. Part of categorising; safe to run any number of times. */
export async function fileSettleUps(repo: SettleUpReader & Pick<SettleUpRepository, "fileAsLoans">): Promise<number> {
  const { matched } = await match(repo);
  if (matched.length) await repo.fileAsLoans(matched);
  return matched.length;
}

/** Payments that may be loans, for you to say, latest first. */
export const loadLoanSuggestions = async (repo: SettleUpReader): Promise<LoanSuggestion[]> => (await match(repo)).suggestions;

/** Storage for a category you choose. The Review page's repository fits. */
interface HandFiling {
  setByHand(ids: string[], categoryId: string, kind: null): Promise<void>;
}

const mustFindOpen = async (repo: SettleUpRepository, id: string): Promise<OpenPayment> => {
  const payment = (await repo.openPayments()).find((p) => p.id === id);
  if (!payment) throw new LoanInputError("That payment was already filed.");
  return payment;
};

/** Says a payment was a loan or repayment with someone. A name the app didn't know becomes theirs. */
export async function confirmLoanPayment(
  { loans, settleUps, review }: { loans: LoanRepository; settleUps: SettleUpRepository; review: HandFiling },
  { paymentId, personId, type }: { paymentId: string; personId: string; type: LoanType },
): Promise<void> {
  const payment = await mustFindOpen(settleUps, paymentId);
  if (isOut(payment) !== (type === "lent" || type === "repaying")) throw new LoanInputError("That doesn't fit which way the money went.");
  const { entries, people, claimed } = await settleUps.loanRecords();
  if (!buildLedger(entries, people, claimed).some((p) => p.id === personId)) throw new LoanInputError("That person no longer exists.");
  const categoryId = await settleUps.categoryId(LOAN_TYPE_CATEGORY[type]);
  if (!categoryId) throw new LoanInputError("The Loans categories are missing.");
  await review.setByHand([payment.id], categoryId, null);
  const payee = personIdOf(people, claimed)(payment.name);
  if (payee !== personId) await mergePeople(loans, payee, personId);
}

/** Says a payment is filed right as it is, so it stops being suggested. */
export async function keepAsFiled({ settleUps, review }: { settleUps: SettleUpRepository; review: HandFiling }, paymentId: string): Promise<void> {
  const payment = await mustFindOpen(settleUps, paymentId);
  if (payment.categoryId === null || payment.needsReview) throw new LoanInputError("Pick its category under Needs a category first.");
  await review.setByHand([payment.id], payment.categoryId, null);
}
