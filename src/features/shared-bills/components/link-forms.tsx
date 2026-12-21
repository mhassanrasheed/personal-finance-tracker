"use client";

import { useActionState } from "react";
import { Button, Notice, Select } from "@/components/ui";
import { forgetSharedLink, linkSharedPayment, type SharedFormState, unlinkSharedPayment } from "../server/actions";

function Mistake({ state }: { state: SharedFormState }) {
  return state ? (
    <Notice tone="error" plain>
      {state.error}
    </Notice>
  ) : null;
}

const ACTIONS = { unlink: unlinkSharedPayment, forget: forgetSharedLink };

/** One button about one payment: count all of it again, or let it be matched again. */
export function PaymentButton({ transactionId, action, label, what }: { transactionId: string; action: keyof typeof ACTIONS; label: string; what: string }) {
  const [state, run, pending] = useActionState<SharedFormState, FormData>(ACTIONS[action], null);
  return (
    <form action={run} className="space-y-1">
      <input type="hidden" name="transaction" value={transactionId} />
      <Button type="submit" variant="quiet" size="sm" disabled={pending} aria-label={`${label}: ${what}`}>
        {label}
      </Button>
      <Mistake state={state} />
    </form>
  );
}

export interface PaymentOption {
  id: string;
  label: string;
}

/** Links a bill you paid to the payment that paid it. */
export function LinkForm({ expenseId, options, what }: { expenseId: number; options: PaymentOption[]; what: string }) {
  const [state, run, pending] = useActionState<SharedFormState, FormData>(linkSharedPayment, null);
  return (
    <form action={run} className="space-y-1">
      <input type="hidden" name="expense" value={expenseId} />
      <div className="flex items-center gap-2">
        <Select name="transaction" required defaultValue="" aria-label={`Payment for ${what}`} className="w-full min-w-0 sm:w-80">
          <option value="" disabled>
            Pick the payment
          </option>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </Select>
        <Button type="submit" variant="secondary" disabled={pending}>
          {pending ? "Linking..." : "Link"}
        </Button>
      </div>
      <Mistake state={state} />
    </form>
  );
}
