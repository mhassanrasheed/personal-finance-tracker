"use client";

import { useActionState } from "react";
import { Button, Select } from "@/components/ui";
import type { LoanType } from "@/domain/model/values";
import { confirmSuggestion, dismissSuggestion, type LoanFormState } from "../server/actions";
import { TYPE_LABELS } from "./format";

const Problem = ({ state }: { state: LoanFormState }) => (state && !state.ok ? <span className="text-xs text-negative">{state.error}</span> : null);

/** Files a payment as a loan or repayment with one person. With more than one type, you pick which. */
export function ConfirmSuggestion({ paymentId, personId, types, label }: { paymentId: string; personId: string; types: LoanType[]; label: string }) {
  const [state, action, pending] = useActionState<LoanFormState, FormData>(confirmSuggestion, null);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="payment" value={paymentId} />
      <input type="hidden" name="person" value={personId} />
      {types.length === 1 ? (
        <input type="hidden" name="type" value={types[0]} />
      ) : (
        <Select name="type" defaultValue={types[0]} aria-label="What happened">
          {types.map((t) => (
            <option key={t} value={t}>
              {TYPE_LABELS[t]}
            </option>
          ))}
        </Select>
      )}
      <Button type="submit" disabled={pending} size="sm" variant="secondary">
        {pending ? "Saving..." : label}
      </Button>
      <Problem state={state} />
    </form>
  );
}

/** Keeps the payment's category as it is and stops asking. */
export function DismissSuggestion({ paymentId }: { paymentId: string }) {
  const [state, action, pending] = useActionState<LoanFormState, FormData>(dismissSuggestion, null);
  return (
    <form action={action} className="inline-flex items-center gap-2">
      <input type="hidden" name="payment" value={paymentId} />
      <Button type="submit" disabled={pending} size="sm" variant="quiet">
        {pending ? "Saving..." : "No, keep its category"}
      </Button>
      <Problem state={state} />
    </form>
  );
}
