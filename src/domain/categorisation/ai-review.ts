import { TX_KINDS, type TxKind } from "../model/values";
import {
  AI_REVIEW_FORMAT_VERSION,
  AUTO_ACCEPT_CONFIDENCE,
  type ReviewRequestFile,
  ReviewResultFile,
} from "./ai-review-format";

/** A transaction waiting for review, as the export needs it. */
export interface AiReviewRow {
  id: string;
  localDate: string;
  amountMinor: number;
  currency: string;
  account: string;
  description: string;
  counterparty: string | null;
  providerCategory: string | null;
  kind: TxKind;
}

export interface AiReviewCategory {
  id: string;
  slug: string;
  name: string;
  parentSlug: string | null;
}

/** What the import needs to know about a transaction named in a result file. */
export interface AiReviewTarget {
  id: string;
  merchantId: string | null;
  /** Rows you filed by hand are never changed by AI answers. */
  setByHand: boolean;
}

export interface AiAnswer {
  id: string;
  categoryId: string;
  kind: TxKind | null;
  /** Low-confidence answers are applied but stay on the Review page. */
  needsReview: boolean;
}

/** Port: storage for AI review files. Implemented in src/data/review. */
export interface AiReviewRepository {
  rowsToReview(limit: number): Promise<AiReviewRow[]>;
  categories(): Promise<AiReviewCategory[]>;
  targets(ids: string[]): Promise<AiReviewTarget[]>;
  /** Sets category_source = ai_review on each row. */
  applyAnswers(answers: AiAnswer[]): Promise<void>;
  /** Saves a shop rule from an AI answer, unless you already have your own rule for that shop. Returns whether it saved one. */
  saveShopRule(merchantId: string, categoryId: string): Promise<boolean>;
}

/** Shop rules from AI answers run after your own rules (priority 10). */
export const AI_RULE_PRIORITY = 50;

export class AiReviewError extends Error {
  override name = "AiReviewError";
}

/** At most this many rows go in one file, so the assistant can handle it in one go. */
export const MAX_ROWS_PER_FILE = 400;

const INSTRUCTIONS = `You are categorising personal bank transactions from the UK.
For each item in "transactions", choose the best category listed in "categories" (use its "slug").
Reply with ONLY a JSON file in this exact shape, and nothing else:
{"format":"finance-tracker/review-result","version":${AI_REVIEW_FORMAT_VERSION},"batchId":"<same batchId>","results":[{"id":"<transaction id>","category":"<slug>","kind":"<optional, one of kinds>","merchant":"<optional clean shop name>","createRule":true,"confidence":0.9,"reason":"<optional, short>"}],"insights":["<optional observations about the spending>"]}
Rules:
- One result per transaction id. Use only slugs listed in "categories".
- Prefer the most specific (child) category that fits; use "other" only when nothing fits.
- Set "createRule" to true when every payment to that shop should get the same category, false when it depends (e.g. a marketplace or a person).
- "confidence" is 0 to 1. Be honest: answers below ${AUTO_ACCEPT_CONFIDENCE} stay flagged for the owner to check.
- Change "kind" only if it is clearly wrong (e.g. a refund shown as a purchase).`;

function amountText(minor: number, currency: string): string {
  const sign = minor < 0 ? "-" : "";
  const abs = Math.abs(minor);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")} ${currency}`;
}

/** Builds the file to hand to an AI assistant. */
export async function buildReviewRequest(repo: AiReviewRepository, batchId: string): Promise<{ file: ReviewRequestFile; count: number }> {
  const [rows, cats] = await Promise.all([repo.rowsToReview(MAX_ROWS_PER_FILE), repo.categories()]);
  const file: ReviewRequestFile = {
    format: "finance-tracker/review-request",
    version: AI_REVIEW_FORMAT_VERSION,
    batchId,
    instructions: INSTRUCTIONS,
    categories: cats.map((c) => ({ slug: c.slug, name: c.name, parent: c.parentSlug })),
    kinds: [...TX_KINDS],
    transactions: rows.map((r) => ({
      id: r.id,
      date: r.localDate,
      amount: amountText(r.amountMinor, r.currency),
      account: r.account,
      description: r.description,
      counterparty: r.counterparty,
      providerCategory: r.providerCategory,
      kind: r.kind,
      currentGuess: null,
    })),
  };
  return { file, count: rows.length };
}

export interface ApplySummary {
  applied: number;
  /** Applied, but left on the Review page because the assistant wasn't sure. */
  flagged: number;
  /** Ids not found, rows you filed by hand, or unknown categories. */
  skipped: number;
  rulesSaved: number;
  insights: string[];
}

/** Reads a result file from an AI assistant and applies its answers. */
export async function applyReviewResult(repo: AiReviewRepository, text: string): Promise<ApplySummary> {
  let json: unknown;
  try {
    json = JSON.parse(text.trim().replace(/^```(?:json)?\s*|\s*```$/g, ""));
  } catch {
    throw new AiReviewError("That file isn't valid JSON. Ask the assistant to reply with the JSON file only.");
  }
  const parsed = ReviewResultFile.safeParse(json);
  if (!parsed.success) {
    throw new AiReviewError("That isn't an AI review result file. Make sure you upload the assistant's answer, not the file you downloaded.");
  }
  const file = parsed.data;

  const bySlug = new Map((await repo.categories()).map((c) => [c.slug, c.id]));
  const latest = new Map(file.results.map((r) => [r.id, r])); // last answer per id wins
  const targets = new Map((await repo.targets([...latest.keys()])).map((t) => [t.id, t]));
  const kinds = new Set<string>(TX_KINDS);

  const answers: AiAnswer[] = [];
  const shopVotes = new Map<string, Set<string>>();
  let skipped = 0;
  for (const r of latest.values()) {
    const target = targets.get(r.id);
    const categoryId = bySlug.get(r.category);
    if (!target || target.setByHand || !categoryId) {
      skipped += 1;
      continue;
    }
    const sure = r.confidence >= AUTO_ACCEPT_CONFIDENCE;
    answers.push({ id: r.id, categoryId, kind: r.kind && kinds.has(r.kind) ? (r.kind as TxKind) : null, needsReview: !sure });
    if (sure && r.createRule && target.merchantId) {
      const votes = shopVotes.get(target.merchantId) ?? new Set<string>();
      votes.add(categoryId);
      shopVotes.set(target.merchantId, votes);
    }
  }
  await repo.applyAnswers(answers);

  let rulesSaved = 0;
  for (const [merchantId, votes] of shopVotes) {
    // A shop the assistant filed two different ways in one file gets no rule.
    if (votes.size === 1 && (await repo.saveShopRule(merchantId, [...votes][0]!))) rulesSaved += 1;
  }

  return {
    applied: answers.length,
    flagged: answers.filter((a) => a.needsReview).length,
    skipped,
    rulesSaved,
    insights: file.insights.slice(0, 20),
  };
}
