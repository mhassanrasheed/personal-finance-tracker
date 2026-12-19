"use client";

import { useActionState } from "react";
import { Button, FileInput, Notice } from "@/components/ui";
import { importLemfi, type LemfiImportState } from "../server/actions";

/** Uploads a LemFi account statement (CSV). */
export function LemfiStatementForm() {
  const [state, action, pending] = useActionState<LemfiImportState, FormData>(importLemfi, null);
  return (
    <form action={action} className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <FileInput name="file" accept=".csv,text/csv" required />
        <Button type="submit" disabled={pending}>
          {pending ? "Importing..." : "Import"}
        </Button>
      </div>
      {state && !state.ok && (
        <Notice tone="error" plain>
          {state.error}
        </Notice>
      )}
      {state?.ok && <Notice tone="success" plain>{state.message}</Notice>}
    </form>
  );
}
