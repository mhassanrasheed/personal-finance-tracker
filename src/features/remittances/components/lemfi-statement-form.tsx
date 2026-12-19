"use client";

import { TriangleAlert } from "lucide-react";
import { useActionState } from "react";
import { importLemfi, type LemfiImportState } from "../server/actions";

/** Uploads a LemFi account statement (CSV). */
export function LemfiStatementForm() {
  const [state, action, pending] = useActionState<LemfiImportState, FormData>(importLemfi, null);
  return (
    <form action={action} className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <input type="file" name="file" accept=".csv,text/csv" required className="text-sm" />
        <button type="submit" disabled={pending} className="rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white hover:bg-brand-600 disabled:opacity-60">
          {pending ? "Importing..." : "Import"}
        </button>
      </div>
      {state && !state.ok && (
        <p role="alert" className="flex items-start gap-2 text-sm text-red-700 dark:text-red-400">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" />
          {state.error}
        </p>
      )}
      {state?.ok && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-400">{state.message}</p>}
    </form>
  );
}
