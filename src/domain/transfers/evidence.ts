import { BUILT_IN_MERCHANTS, isInvestmentPlatform } from "../categorisation/built-in";
import { nameKey } from "../loans/names";
import type { TransferLeg } from "./match";

/** Names the matcher can recognise. */
export interface KnownNames {
  /** The other party on payments the bank itself marked as moves between your accounts: mostly your own name. */
  own: readonly string[];
  /** People on the Loans page. */
  people: readonly string[];
}

/** What a payment's own details say: it stayed between your accounts, it went to someone else, or nothing either way. */
export type Evidence = "own" | "someone_else" | "none";

/** Top-level categories for money that stays yours. */
const OWN_CATEGORIES: ReadonlySet<string> = new Set(["transfers", "debt-repayments", "savings-investments"]);
/** Categories that say nothing about who was paid. */
const SILENT_CATEGORIES: ReadonlySet<string> = new Set(["other"]);

/** Words banks put around names, and the banks' own names: they never tell one person from another. */
const GENERIC = new Set(
  "mr mrs ms miss dr monzo starling barclays barclaycard amex american express bank flex transfer transfers payment payments faster top up from to ref the and my own savings current account joint card".split(" "),
);
const wordsOf = (text: string | null) => nameKey(text ?? "").split(" ").filter((w) => w.length > 1 && !/\d/.test(w) && !GENERIC.has(w));

/** A word is yours when this share of your own-account payments has it, and at least two do. */
const OWN_SHARE = 0.2;
const OWN_MIN = 2;

/** Learns the words of your own name, as nothing stores it. A friend who slips in once or twice is too rare to count. */
export function learnOwnWords(names: readonly string[]): Set<string> {
  const lists = names.map((n) => new Set(wordsOf(n))).filter((w) => w.size > 0);
  const uses = new Map<string, number>();
  for (const words of lists) for (const w of words) uses.set(w, (uses.get(w) ?? 0) + 1);
  return new Set([...uses].filter(([, n]) => n >= OWN_MIN && n >= lists.length * OWN_SHARE).map(([w]) => w));
}

/** You filed it under something that isn't a move between your accounts, so it is never paired automatically. */
export const filedElsewhere = (l: Pick<TransferLeg, "filedByHandAs">) => l.filedByHandAs !== null && !OWN_CATEGORIES.has(l.filedByHandAs);

/** Reads payments for evidence, given the names you are known by and the people you know. */
export function evidenceReader(names: KnownNames): (leg: TransferLeg) => Evidence {
  const own = learnOwnWords(names.own);
  // "Monzo" or your own name can end up on the Loans page; neither is someone else.
  const people = [...new Set(names.people.filter((p) => wordsOf(p).some((w) => !own.has(w))).map(nameKey))];

  const namesPerson = (l: TransferLeg) => {
    const texts = [nameKey(l.description), nameKey(l.counterparty ?? "")];
    // One word on its own ("Sam") could be part of anything, so it has to be the whole text.
    return people.some((p) => texts.some((t) => t === p || (p.includes(" ") && ` ${t} `.includes(` ${p} `))));
  };
  const namesYou = (l: TransferLeg) => [l.description, l.counterparty].some((t) => new Set(wordsOf(t).filter((w) => own.has(w))).size >= 2);

  return (l) => {
    if (l.filedByHandAs !== null && OWN_CATEGORIES.has(l.filedByHandAs)) return "own";
    if (l.kind === "card_repayment" || l.kind === "flex_repayment") return "own";
    if (namesPerson(l)) return "someone_else";
    if (l.kind === "internal_transfer" || l.accountType === "flex" || namesYou(l)) return "own";

    const text = `${l.description} ${l.counterparty ?? ""}`;
    if (isInvestmentPlatform(text) || BUILT_IN_MERCHANTS.some((m) => m.pattern.test(text))) return "someone_else";
    if (l.usuallyFiledAs !== null && !OWN_CATEGORIES.has(l.usuallyFiledAs) && !SILENT_CATEGORIES.has(l.usuallyFiledAs)) return "someone_else";
    const payee = wordsOf(l.counterparty);
    if (own.size > 0 && payee.length > 0 && !payee.some((w) => own.has(w))) return "someone_else";
    return "none";
  };
}

/**
 * Same amounts and close dates happen by chance, so a pair needs a reason: one side has to say it was a move
 * between your accounts, and the other must not name someone else (unless both say it was).
 */
export function pairIsBelievable(a: Evidence, b: Evidence): boolean {
  if (a === "own" && b === "own") return true;
  return (a === "own" && b === "none") || (a === "none" && b === "own");
}
