"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui";
import { addTripPayment, removeTripPayment, type TripFormState } from "../server/actions";

/** Adds one payment to the trip. `name` is read out, as every row has the same button. */
export function AddPaymentButton({ tripId, transactionId, name }: { tripId: string; transactionId: string; name: string }) {
  const [state, action, pending] = useActionState<TripFormState, FormData>(addTripPayment, null);
  return (
    <form action={action}>
      <input type="hidden" name="trip" value={tripId} />
      <input type="hidden" name="transaction" value={transactionId} />
      <Button type="submit" size="sm" variant="secondary" disabled={pending} aria-label={`Add ${name} to this trip`}>
        {pending ? "Adding..." : "Add"}
      </Button>
      {state && !state.ok && (
        <p role="alert" className="mt-1 text-xs text-negative">
          {state.error}
        </p>
      )}
    </form>
  );
}

/** Takes an added payment out of the trip. The payment itself stays. */
export function RemovePaymentButton({ transactionId, name }: { transactionId: string; name: string }) {
  const [state, action, pending] = useActionState<TripFormState, FormData>(removeTripPayment, null);
  return (
    <form action={action} className="inline">
      <input type="hidden" name="transaction" value={transactionId} />
      <button type="submit" disabled={pending} aria-label={`Remove ${name} from this trip`} className="py-1 text-accent hover:underline disabled:opacity-60">
        {pending ? "Removing..." : "Remove"}
      </button>
      {state && !state.ok && (
        <span role="alert" className="ml-2 text-negative">
          {state.error}
        </span>
      )}
    </form>
  );
}
