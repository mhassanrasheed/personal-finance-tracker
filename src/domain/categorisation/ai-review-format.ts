/**
 * File format for AI-assisted categorisation, usable with any AI assistant (no API key needed).
 *
 * 1. The app exports transactions with needs_review = true to a JSON file.
 * 2. You give the file to an AI assistant and ask it to categorise it (the file carries its own
 *    instructions and the allowed category slugs, so the prompt can be one line).
 * 3. The assistant writes the result file; you import it. Each accepted answer updates the
 *    transaction and, when `createRule` is true, adds a learned rule so the merchant never needs
 *    review again.
 *
 * A future API-based categoriser will use the same request/response shapes, so moving from the
 * file round-trip to an API changes the transport, not the logic.
 */
import { z } from "zod";

export const AI_REVIEW_FORMAT_VERSION = 1;

export const ReviewRequestItem = z.object({
  id: z.string().uuid(),
  date: z.string(), // YYYY-MM-DD
  amount: z.string(), // "-12.50 GBP" (human readable on purpose)
  account: z.string(), // "Monzo", "Amex"
  description: z.string(),
  counterparty: z.string().nullable(),
  providerCategory: z.string().nullable(),
  /** The type the app worked out, e.g. "card_purchase". */
  kind: z.string().optional(),
  currentGuess: z
    .object({ category: z.string(), kind: z.string(), confidence: z.number() })
    .nullable(),
});

export const ReviewRequestFile = z.object({
  format: z.literal("finance-tracker/review-request"),
  version: z.literal(AI_REVIEW_FORMAT_VERSION),
  batchId: z.string().uuid(),
  instructions: z.string(),
  categories: z.array(z.object({ slug: z.string(), name: z.string(), parent: z.string().nullable() })),
  kinds: z.array(z.string()),
  transactions: z.array(ReviewRequestItem),
});

export const ReviewResultItem = z.object({
  id: z.string().uuid(),
  category: z.string(), // category slug; must exist (or be in newCategories)
  kind: z.string().optional(),
  merchant: z.string().optional(), // clean display name, e.g. "Tesco"
  isRecurring: z.boolean().optional(),
  createRule: z.boolean().default(true),
  confidence: z.number().min(0).max(1),
  reason: z.string().optional(),
});

export const ReviewResultFile = z.object({
  format: z.literal("finance-tracker/review-result"),
  version: z.literal(AI_REVIEW_FORMAT_VERSION),
  batchId: z.string().uuid(),
  newCategories: z
    .array(z.object({ slug: z.string(), name: z.string(), parent: z.string().nullable() }))
    .default([]),
  results: z.array(ReviewResultItem),
  insights: z.array(z.string()).default([]), // free-text observations, shown on the dashboard
});

export type ReviewRequestFile = z.infer<typeof ReviewRequestFile>;
export type ReviewResultFile = z.infer<typeof ReviewResultFile>;

/** Results below this confidence are applied but stay flagged for your review. */
export const AUTO_ACCEPT_CONFIDENCE = 0.8;
