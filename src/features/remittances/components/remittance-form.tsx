"use client";

import { useActionState } from "react";
import { Button, Field, Input, Notice, Select } from "@/components/ui";
import { REMITTANCE_PURPOSES } from "@/domain/model/values";
import { PURPOSE_LABELS } from "@/domain/remittances";
import { addRemittance, type RemittanceFormState } from "../server/actions";

/** Records one transfer. From a waiting bank payment, the date and amount are filled in. */
export function RemittanceForm({ funding }: { funding?: { transactionId: string; localDate: string; paid: string } }) {
  const [state, action, pending] = useActionState<RemittanceFormState, FormData>(addRemittance, null);
  if (state?.ok && funding) return <Notice tone="success" plain>{state.message}</Notice>;

  return (
    <form action={action} className="space-y-3">
      {funding && <input type="hidden" name="fundingTransactionId" value={funding.transactionId} />}
      <div className="grid grid-cols-2 items-end gap-3 sm:flex sm:flex-wrap">
        <Field label="Sent on">
          <Input type="date" name="sentOn" required defaultValue={funding?.localDate} />
        </Field>
        <Field label="You paid (£)">
          <Input name="paid" required inputMode="decimal" defaultValue={funding?.paid} placeholder="500.00" className="w-full sm:w-28" />
        </Field>
        <Field label="Fee (£)">
          <Input name="fee" inputMode="decimal" placeholder="0.00" className="w-full sm:w-24" />
        </Field>
        <Field label="Received (Rs)">
          <Input name="received" inputMode="decimal" placeholder="Optional" className="w-full sm:w-32" />
        </Field>
        <Field label="To">
          <Input name="recipient" maxLength={80} placeholder="Optional" className="w-full sm:w-40" />
        </Field>
        <Field label="For">
          <Select name="purpose" defaultValue="home">
            {REMITTANCE_PURPOSES.map((p) => (
              <option key={p} value={p}>
                {PURPOSE_LABELS[p]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="LemFi reference">
          <Input name="reference" maxLength={60} placeholder="Optional" className="w-full sm:w-36" />
        </Field>
        <Button type="submit" disabled={pending} className="col-start-2 sm:col-start-auto">
          {pending ? "Saving..." : "Save"}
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
