"use client";

import { useActionState } from "react";
import { Button, Select } from "@/components/ui";
import { REMITTANCE_PURPOSES, type RemittancePurpose } from "@/domain/model/values";
import { PURPOSE_LABELS } from "@/domain/remittances";
import { changePurpose, type ChangePurposeState } from "../server/actions";

/** Shows a transfer's purpose with a "change" control, optionally for every transfer to the same person. */
export function ChangePurpose({ remittanceId, purpose, recipient }: { remittanceId: string; purpose: RemittancePurpose; recipient: string | null }) {
  const [state, action, pending] = useActionState<ChangePurposeState, FormData>(changePurpose, null);
  return (
    <details className="group text-xs">
      <summary className="cursor-pointer list-none py-1 text-secondary hover:text-accent md:py-0.5 [&::-webkit-details-marker]:hidden">
        {PURPOSE_LABELS[purpose]} <span className="text-accent group-open:hidden">· change</span>
      </summary>
      <form action={action} className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
        <input type="hidden" name="id" value={remittanceId} />
        <Select name="purpose" defaultValue={purpose} aria-label="Purpose" controlSize="sm">
          {REMITTANCE_PURPOSES.map((p) => (
            <option key={p} value={p}>
              {PURPOSE_LABELS[p]}
            </option>
          ))}
        </Select>
        {recipient && (
          <label className="flex items-center gap-2 text-secondary">
            <input type="checkbox" name="sameRecipient" defaultChecked className="size-4 shrink-0" /> Every transfer to {recipient}
          </label>
        )}
        <Button type="submit" disabled={pending} size="sm">
          {pending ? "Saving..." : "Save"}
        </Button>
        {state && (
          <span role="status" className={state.ok ? "text-positive" : "text-negative"}>
            {state.ok ? state.message : state.error}
          </span>
        )}
      </form>
    </details>
  );
}
