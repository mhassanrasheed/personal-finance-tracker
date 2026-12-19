"use client";

import { useActionState } from "react";
import { Button, FileInput } from "@/components/ui";
import { importSplitwiseFile, type LoanFormState } from "../server/actions";
import { FormNotice } from "./form-notice";

/** Uploads a Splitwise export (JSON). */
export function SplitwiseForm() {
  const [state, action, pending] = useActionState<LoanFormState, FormData>(importSplitwiseFile, null);
  return (
    <form action={action} className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <FileInput name="file" accept=".json,application/json" required aria-label="Splitwise export" />
        <Button type="submit" disabled={pending}>
          {pending ? "Importing..." : "Import"}
        </Button>
      </div>
      <FormNotice state={state} />
    </form>
  );
}
