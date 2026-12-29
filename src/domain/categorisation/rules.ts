import type { CategorySource, RuleMatch, TxKind } from "../model/values";

/** Who made a rule: you, an AI review file, or the app itself (LemFi's payee, learned from its statement). */
export type RuleMaker = "you" | "ai" | "learned";

export const ruleMaker = (source: CategorySource): RuleMaker => (source === "user" ? "you" : source === "ai_review" || source === "ai_api" ? "ai" : "learned");

/** A rule as the Rules page lists it. */
export interface FilingRule {
  id: string;
  matchType: RuleMatch;
  /** The shop's name for a shop rule, else the text it looks for. */
  matches: string;
  accountName: string | null;
  minAmountMinor: number | null;
  maxAmountMinor: number | null;
  direction: "in" | "out" | null;
  /** With its parent, e.g. "Transport and fuel › Fuel". */
  category: string;
  setKind: TxKind | null;
  maker: RuleMaker;
  isEnabled: boolean;
  /** Payments filed by it now. */
  payments: number;
}

/** Port: storage for the Rules page. Implemented in src/data/categorisation. */
export interface RuleRepository {
  listRules(): Promise<FilingRule[]>;
  /**
   * Deletes a rule, or turns it off, and hands back the payments it filed: their category, and a type the rule
   * set, are cleared to be worked out again. Anything you or AI review chose stays. Returns those payments' ids,
   * or null when there is no such rule.
   */
  deleteRule(id: string): Promise<string[] | null>;
  turnOffRule(id: string): Promise<string[] | null>;
  /** False when there is no such rule. */
  turnOnRule(id: string): Promise<boolean>;
  /** How many of these payments are waiting on the Review page. */
  countInReview(ids: readonly string[]): Promise<number>;
}
