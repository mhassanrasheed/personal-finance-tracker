"use client";

import { TriangleAlert } from "lucide-react";
import { useActionState } from "react";
import { REMITTANCE_PURPOSES } from "@/domain/model/values";
import { addRemittance, type RemittanceFormState } from "../server/actions";

const field = "rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900";
const PURPOSE_LABELS: Record<(typeof REMITTANCE_PURPOSES)[number], string> = { family: "Family", savings: "Savings", gift: "Gift", other: "Other" };

/** Records one transfer. From a waiting bank payment, the date and amount are filled in. */
export function RemittanceForm({ funding }: { funding?: { transactionId: string; localDate: string; paid: string } }) {
  const [state, action, pending] = useActionState<RemittanceFormState, FormData>(addRemittance, null);
  if (state?.ok && funding) return <p role="status" className="text-sm text-emerald-700 dark:text-emerald-400">{state.message}</p>;

  return (
    <form action={action} className="space-y-3">
      {funding && <input type="hidden" name="fundingTransactionId" value={funding.transactionId} />}
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-zinc-600 dark:text-zinc-400">Sent on</span>
          <input type="date" name="sentOn" required defaultValue={funding?.localDate} className={field} />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-zinc-600 dark:text-zinc-400">You paid (£)</span>
          <input name="paid" required inputMode="decimal" defaultValue={funding?.paid} placeholder="500.00" className={`${field} w-28`} />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-zinc-600 dark:text-zinc-400">Fee (£)</span>
          <input name="fee" inputMode="decimal" placeholder="0.00" className={`${field} w-24`} />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-zinc-600 dark:text-zinc-400">Received (Rs)</span>
          <input name="received" required inputMode="decimal" placeholder="185000" className={`${field} w-32`} />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-zinc-600 dark:text-zinc-400">To</span>
          <input name="recipient" maxLength={80} placeholder="Optional" className={`${field} w-40`} />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-zinc-600 dark:text-zinc-400">For</span>
          <select name="purpose" defaultValue="family" className={field}>
            {REMITTANCE_PURPOSES.map((p) => (
              <option key={p} value={p}>
                {PURPOSE_LABELS[p]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-zinc-600 dark:text-zinc-400">LemFi reference</span>
          <input name="reference" maxLength={60} placeholder="Optional" className={`${field} w-36`} />
        </label>
        <button type="submit" disabled={pending} className="rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white hover:bg-brand-600 disabled:opacity-60">
          {pending ? "Saving..." : "Save"}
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
