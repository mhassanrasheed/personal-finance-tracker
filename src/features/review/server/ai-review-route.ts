import "server-only";
import { randomUUID } from "node:crypto";
import { DrizzleAiReviewRepository, getDb } from "@/data";
import { buildReviewRequest } from "@/domain/categorisation";
import { requireSession } from "@/features/auth";

/** GET /api/review/export: downloads the transactions waiting for review, as a file for an AI assistant. */
export async function downloadReviewFile() {
  await requireSession();
  const { file } = await buildReviewRequest(new DrizzleAiReviewRepository(getDb()), randomUUID());
  const day = new Date().toISOString().slice(0, 10);
  return new Response(JSON.stringify(file, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="review-request-${day}.json"`,
      "cache-control": "no-store",
    },
  });
}
