"use client";

import { useActionState, useState } from "react";
import { Button, Field, Input, Notice } from "@/components/ui";
import { isFromStatement, isPaidSettled, type Remittance, totalPaidMinor, typedRate } from "@/domain/remittances";
import { editTransfer, type RemittanceFormState } from "../server/actions";

const pounds = (minor: number) => (minor / 100).toFixed(2);

/** Puts a transfer right. What LemFi's statement or the bank payment settles isn't offered. */
export function EditTransferForm({ transfer: r, onClose }: { transfer: Remittance; onClose: () => void }) {
  const [typed, setTyped] = useState({
    sentOn: r.sentOn,
    paid: pounds(totalPaidMinor(r)),
    fee: r.feeMinor > 0 ? pounds(r.feeMinor) : "",
    received: r.receiveAmountMinor === null ? "" : String(r.receiveAmountMinor / 100),
    recipient: r.recipientName ?? "",
    reference: r.reference ?? "",
  });
  const [state, action, pending] = useActionState<RemittanceFormState, FormData>(async (prev, form) => {
    const result = await editTransfer(prev, form);
    if (result?.ok) onClose();
    return result;
  }, null);
  const field = (name: keyof typeof typed) => ({ name, value: typed[name], onChange: (e: { target: { value: string } }) => setTyped((t) => ({ ...t, [name]: e.target.value })) });
  const fromStatement = isFromStatement(r);
  const paidSettled = isPaidSettled(r);
  const rate = typedRate(totalPaidMinor(r), typed.received);

  return (
    <form action={action} className="space-y-3 pt-2 pb-1">
      <input type="hidden" name="id" value={r.id} />
      <div className="grid grid-cols-2 items-end gap-3 sm:flex sm:flex-wrap">
        {!fromStatement && (
          <Field label="Sent on">
            <Input type="date" required {...field("sentOn")} />
          </Field>
        )}
        {!paidSettled && (
          <Field label="You paid (£)">
            <Input required inputMode="decimal" className="w-full sm:w-28" {...field("paid")} />
          </Field>
        )}
        <Field label="Received (Rs)">
          <Input inputMode="decimal" autoComplete="off" autoFocus className="w-full sm:w-32" {...field("received")} />
        </Field>
        <Field label="Fee (£)">
          <Input inputMode="decimal" autoComplete="off" placeholder="0.00" className="w-full sm:w-24" {...field("fee")} />
        </Field>
        {!fromStatement && (
          <>
            <Field label="To">
              <Input maxLength={80} placeholder="Optional" className="w-full sm:w-40" {...field("recipient")} />
            </Field>
            <Field label="LemFi reference">
              <Input maxLength={60} placeholder="Optional" className="w-full sm:w-36" {...field("reference")} />
            </Field>
          </>
        )}
        <div className="col-span-full flex gap-2">
          <Button type="submit" disabled={pending}>
            {pending ? "Saving..." : "Save"}
          </Button>
          <Button variant="quiet" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </div>
      {state && !state.ok ? (
        <Notice tone="error" plain>
          {state.error}
        </Notice>
      ) : (
        paidSettled && (
          <p className="text-xs text-muted">
            {rate !== null && <span className="tabular-nums">Rs {rate.toFixed(2)} to £1 with the fee included. </span>}
            {fromStatement ? "The date, amount and name come from LemFi's statement." : "The amount comes from the bank payment."}
          </p>
        )
      )}
    </form>
  );
}
