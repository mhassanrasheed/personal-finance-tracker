import type { CategorySource, RuleMatch, TxKind } from "../model/values";
import { BUILT_IN_MERCHANTS, INVESTING, INVESTMENT_WITHDRAWN, isInvestmentPlatform, KIND_CATEGORY, PROVIDER_CATEGORY } from "./built-in";

/** A category rule as the categoriser sees it (your rules and learned ones). */
export interface CategoryRule {
  id: string;
  matchType: RuleMatch;
  pattern: string;
  merchantId: string | null;
  accountId: string | null;
  minAmountMinor: number | null;
  maxAmountMinor: number | null;
  direction: "in" | "out" | null;
  categoryId: string;
  setKind: TxKind | null;
  /** Lower runs first. */
  priority: number;
}

export interface CategoriseInput {
  kind: TxKind;
  kindSetByHand: boolean;
  amountMinor: number;
  accountId: string;
  description: string;
  counterparty: string | null;
  providerCategory: string | null;
  merchantId: string | null;
}

export interface CategoriseContext {
  /** Enabled rules, sorted by priority. */
  rules: CategoryRule[];
  categoryIdBySlug: ReadonlyMap<string, string>;
  /** Learned from your history: merchant -> its usual category. */
  merchantDefaults: ReadonlyMap<string, string>;
}

export interface CategoriseResult {
  categoryId: string;
  source: CategorySource;
  ruleId: string | null;
  needsReview: boolean;
  /** A rule may also set the kind (never over one set by hand). */
  kind?: TxKind;
}

const SALARY = /\b(salary|payroll|wages)\b/i;

/** Lower-cased whole-word / regex match, never throwing on a bad pattern. */
function matches(rule: CategoryRule, t: CategoriseInput): boolean {
  if (rule.accountId && rule.accountId !== t.accountId) return false;
  if (rule.direction === "out" && t.amountMinor >= 0) return false;
  if (rule.direction === "in" && t.amountMinor <= 0) return false;
  const abs = Math.abs(t.amountMinor);
  if (rule.minAmountMinor !== null && abs < rule.minAmountMinor) return false;
  if (rule.maxAmountMinor !== null && abs > rule.maxAmountMinor) return false;
  switch (rule.matchType) {
    case "merchant":
      return rule.merchantId !== null && rule.merchantId === t.merchantId;
    case "description_contains":
      return t.description.toLowerCase().includes(rule.pattern.toLowerCase());
    case "counterparty":
      return (t.counterparty ?? "").toLowerCase().includes(rule.pattern.toLowerCase());
    case "description_regex":
      try {
        return new RegExp(rule.pattern, "i").test(t.description);
      } catch {
        return false;
      }
  }
}

/**
 * Picks a category, stopping at the first confident answer:
 * your rules, investment platforms, kind (transfers, savings, repayments, income...), the merchant's usual category,
 * well-known merchants, the bank's own category, and finally "Other" flagged for review.
 * Pure: everything it needs is passed in. Rows you categorised by hand never reach it.
 */
export function categorise(t: CategoriseInput, ctx: CategoriseContext): CategoriseResult {
  const id = (slug: string) => ctx.categoryIdBySlug.get(slug);
  const bySlug = (slug: string, source: CategorySource, needsReview = false): CategoriseResult | null => {
    const categoryId = id(slug);
    return categoryId ? { categoryId, source, ruleId: null, needsReview } : null;
  };

  // 1. Rules come first so you can override anything, including "this transfer is really rent".
  for (const rule of ctx.rules) {
    if (!matches(rule, t)) continue;
    return {
      categoryId: rule.categoryId,
      source: "rule",
      ruleId: rule.id,
      needsReview: false,
      ...(rule.setKind && !t.kindSetByHand && rule.setKind !== t.kind && { kind: rule.setKind }),
    };
  }

  // 2. Money to or from an investment platform is investing, whatever the bank calls it.
  const text = `${t.description} ${t.counterparty ?? ""}`;
  if (t.amountMinor !== 0 && isInvestmentPlatform(text)) {
    const r = bySlug(t.amountMinor < 0 ? INVESTING : INVESTMENT_WITHDRAWN, "rule");
    if (r) return r;
  }

  // 3. The kind decides for money that isn't spending.
  const kindSlug = KIND_CATEGORY[t.kind];
  if (kindSlug) {
    const slug = t.kind === "income" && SALARY.test(`${t.description} ${t.counterparty ?? ""}`) ? "income.salary" : kindSlug;
    const r = bySlug(slug, "rule");
    if (r) return r;
  }

  // 4. The merchant's usual category, learned from your history.
  if (t.merchantId) {
    const categoryId = ctx.merchantDefaults.get(t.merchantId);
    if (categoryId) return { categoryId, source: "rule", ruleId: null, needsReview: false };
  }

  // 5. Well-known merchants.
  for (const m of BUILT_IN_MERCHANTS) {
    if (m.pattern.test(text)) {
      const r = bySlug(m.slug, "rule");
      if (r) return r;
    }
  }

  // 6. The bank's own category (Monzo, Starling).
  const provider = t.providerCategory ? PROVIDER_CATEGORY[t.providerCategory.toLowerCase()] : undefined;
  if (provider) {
    const r = bySlug(provider, "provider");
    if (r) return r;
  }

  // 7. Don't know: "Other", flagged for review (and the AI review export).
  const other = id("other");
  if (!other) throw new Error('The "other" category is missing. Run npm run db:seed.');
  return { categoryId: other, source: "default", ruleId: null, needsReview: true };
}
