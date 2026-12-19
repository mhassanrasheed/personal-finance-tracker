"use client";

import { useActionState } from "react";
import { Button, Select } from "@/components/ui";
import { changeTransferType, type LoanFormState } from "../server/actions";
import { FormNotice } from "./form-notice";
import { TYPE_LABELS } from "./format";

/** Says whether a loan sent home was you lending, or you paying them back. */
export function TransferTypeForm({ id, type }: { id: string; type: string }) {
  const [state, action, pending] = useActionState<LoanFormState, FormData>(changeTransferType, null);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="id" value={id} />
      <div className="flex flex-wrap gap-2">
        <Select name="type" defaultValue={type} aria-label="What happened">
          <option value="lent">{TYPE_LABELS.lent}</option>
          <option value="repaying">{TYPE_LABELS.repaying}</option>
        </Select>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving..." : "Save"}
        </Button>
      </div>
      <FormNotice state={state} />
    </form>
  );
}
