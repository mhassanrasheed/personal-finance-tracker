"use client";

import { Download } from "lucide-react";
import { useActionState } from "react";
import { Button, buttonClass, Card, FileInput, Notice } from "@/components/ui";
import { type AiImportState, importAiReview } from "../server/actions";

/** Download the rows to review, give the file to an AI assistant, then upload its answer. */
export function AiReviewPanel({ perFile, total }: { perFile: number; total: number }) {
  const [state, action, pending] = useActionState<AiImportState, FormData>(importAiReview, null);
  return (
    <Card>
      <h2 className="mb-2 text-base font-medium">Do many at once with a file</h2>
      <ol className="mb-4 max-w-2xl list-decimal space-y-1 pl-5 text-sm text-secondary">
        <li>
          Download the file{total > perFile ? ` (the newest ${perFile} of ${total.toLocaleString("en-GB")}; do the rest in later rounds)` : ""}. It
          holds only dates, amounts, account names and descriptions.
        </li>
        <li>Give it to your AI assistant and ask it to &ldquo;categorise this file&rdquo;. Save its answer as a .json file.</li>
        <li>Upload the answer here. Anything it wasn&rsquo;t sure about stays on this page.</li>
      </ol>
      <div className="flex flex-wrap items-center gap-3">
        <a href="/api/review/export" className={buttonClass({ variant: "secondary" })}>
          <Download className="size-4" /> Download file
        </a>
        <form action={action} className="flex flex-wrap items-center gap-3">
          <FileInput name="file" accept=".json,application/json" required aria-label="Assistant's answer file" />
          <Button type="submit" variant="secondary" disabled={pending}>
            {pending ? "Importing..." : "Import answer"}
          </Button>
        </form>
      </div>
      {state && (
        <Notice tone={state.ok ? "success" : "error"} plain className="mt-3">
          {state.ok ? state.message : state.error}
          {state.ok && state.insights.length > 0 && (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-secondary">
              {state.insights.map((i, n) => (
                <li key={n}>{i}</li>
              ))}
            </ul>
          )}
        </Notice>
      )}
    </Card>
  );
}
