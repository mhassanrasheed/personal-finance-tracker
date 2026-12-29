import type { CategorySource, TxKind } from "../model/values";
import { BUILT_IN_MERCHANTS, INVESTING, INVESTMENT_WITHDRAWN, isInvestmentPlatform, KIND_CATEGORY } from "./built-in";
import { type RuleMaker, ruleMaker } from "./rules";

/** What put a payment in its category. */
export type FiledBy =
  | { by: "you" | "ai" | "bank" | "lemfi" | "type" | "platform" | "settle-up" | "known-shop" | "usual" | "automatic" | "nothing" }
  | { by: "rule"; ruleId: string; name: string; maker: RuleMaker };

export interface FiledPayment {
  categorySlug: string | null;
  categorySource: CategorySource;
  /** The rule that filed it, if one did. */
  rule: { id: string; name: string; source: CategorySource } | null;
  kind: TxKind;
  /** The kind was worked out from the category, so it can't be the reason for it. */
  kindFromCategory: boolean;
  hasMerchant: boolean;
  description: string;
  counterparty: string | null;
}

/**
 * Works out what filed a payment, from what was saved with it. Only rules are saved by id: for the categoriser's
 * other steps this follows their order (see categorise) and takes the first that gives the category it has.
 */
export function explainFiling(t: FiledPayment): FiledBy {
  const slug = t.categorySlug;
  if (slug === null || t.categorySource === "default") return { by: "nothing" };
  if (t.categorySource === "user") return { by: "you" };
  if (t.categorySource === "ai_review" || t.categorySource === "ai_api") return { by: "ai" };
  if (t.categorySource === "provider") return { by: slug.split(".")[0] === "international-transfers" ? "lemfi" : "bank" };
  if (t.rule) return { by: "rule", ruleId: t.rule.id, name: t.rule.name, maker: ruleMaker(t.rule.source) };

  if (slug.split(".")[0] === "loans") return { by: "settle-up" };
  const text = `${t.description} ${t.counterparty ?? ""}`;
  if ((slug === INVESTING || slug === INVESTMENT_WITHDRAWN) && isInvestmentPlatform(text)) return { by: "platform" };
  if (!t.kindFromCategory && (KIND_CATEGORY[t.kind] === slug || (t.kind === "income" && slug === "income.salary"))) return { by: "type" };
  if (BUILT_IN_MERCHANTS.find((m) => m.pattern.test(text))?.slug === slug) return { by: "known-shop" };
  return { by: t.hasMerchant ? "usual" : "automatic" };
}
