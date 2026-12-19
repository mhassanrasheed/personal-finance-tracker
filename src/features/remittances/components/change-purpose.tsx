"use client";

import { useActionState } from "react";
import { REMITTANCE_PURPOSES, type RemittancePurpose } from "@/domain/model/values";
import { PURPOSE_LABELS } from "@/domain/remittances";
import { changePurpose, type ChangePurposeState } from "../server/actions";

const field = "rounded-lg border border-zinc-300 bg-white px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-900";

/** Shows a transfer's purpose with a "change" control, optionally for every transfer to the same person. */
export function ChangePurpose({ remittanceId, purpose, recipient }: { remittanceId: string; purpose: RemittancePurpose; recipient: string | null }) {
  const [state, action, pending] = useActionState<ChangePurposeState, FormData>(changePurpose, null);
  return (
    <details className="group text-xs">
      <summary className="cursor-pointer list-none text-zinc-600 hover:text-brand-600 dark:text-zinc-400">
        {PURPOSE_LABELS[purpose]} <span className="text-brand-600 group-open:hidden">· change</span>
      </summary>
      <form action={action} className="mt-2 flex flex-wrap items-center gap-2">
        <input type="hidden" name="id" value={remittanceId} />
        <select name="purpose" defaultValue={purpose} aria-label="Purpose" className={field}>
          {REMITTANCE_PURPOSES.map((p) => (
            <option key={p} value={p}>
              {PURPOSE_LABELS[p]}
            </option>
          ))}
        </select>
        {recipient && (
          <label className="flex items-center gap-1 text-zinc-500">
            <input type="checkbox" name="sameRecipient" defaultChecked /> Every transfer to {recipient}
          </label>
        )}
        <button type="submit" disabled={pending} className="rounded-lg bg-brand-500 px-3 py-1 font-medium text-white hover:bg-brand-600 disabled:opacity-60">
          {pending ? "Saving…" : "Save"}
        </button>
        {state && (
          <span role="status" className={state.ok ? "text-emerald-600" : "text-red-600"}>
            {state.ok ? state.message : state.error}
          </span>
        )}
      </form>
    </details>
  );
}
