"use client";

import { Download, Sparkles } from "lucide-react";
import { useActionState } from "react";
import { type AiImportState, importAiReview } from "../server/actions";

/** Download the rows to review, give the file to an AI assistant, then upload its answer. */
export function AiReviewPanel({ perFile, total }: { perFile: number; total: number }) {
  const [state, action, pending] = useActionState<AiImportState, FormData>(importAiReview, null);
  return (
    <section className="mb-6 rounded-2xl border border-zinc-200 p-4 dark:border-zinc-800">
      <h2 className="mb-1 flex items-center gap-2 text-sm font-medium">
        <Sparkles className="size-4 text-brand-500" /> Let an AI assistant do the first pass
      </h2>
      <ol className="mb-3 list-decimal space-y-1 pl-5 text-sm text-zinc-600 dark:text-zinc-400">
        <li>
          Download the file{total > perFile ? ` (the newest ${perFile} of ${total.toLocaleString("en-GB")}; do the rest in later rounds)` : ""}. It
          holds only dates, amounts, account names and descriptions.
        </li>
        <li>Give it to your AI assistant and ask it to &ldquo;categorise this file&rdquo;. Save its answer as a .json file.</li>
        <li>Upload the answer here. Anything it wasn&rsquo;t sure about stays on this page.</li>
      </ol>
      <div className="flex flex-wrap items-center gap-3">
        <a
          href="/api/review/export"
          className="inline-flex items-center gap-2 rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
        >
          <Download className="size-4" /> Download file
        </a>
        <form action={action} className="flex flex-wrap items-center gap-3">
          <input
            type="file"
            name="file"
            accept=".json,application/json"
            required
            aria-label="Assistant's answer file"
            className="text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-zinc-100 file:px-3 file:py-2 file:text-sm file:font-medium dark:file:bg-zinc-800 dark:file:text-zinc-100"
          />
          <button
            type="submit"
            disabled={pending}
            className="rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white hover:bg-brand-600 disabled:opacity-60"
          >
            {pending ? "Importing…" : "Import answer"}
          </button>
        </form>
      </div>
      {state && (
        <div role="status" className={`mt-3 text-sm ${state.ok ? "text-emerald-600" : "text-red-600"}`}>
          {state.ok ? state.message : state.error}
          {state.ok && state.insights.length > 0 && (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-zinc-600 dark:text-zinc-400">
              {state.insights.map((i, n) => (
                <li key={n}>{i}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
