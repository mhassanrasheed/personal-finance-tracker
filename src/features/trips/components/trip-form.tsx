"use client";

import { useActionState } from "react";
import { Button, Field, Input, Notice } from "@/components/ui";
import type { Trip } from "@/domain/trips";
import { createTrip, type TripFormState, updateTrip } from "../server/actions";


/** Adds a trip, or edits one when `trip` is given. A found trip is saved as a new trip of yours. */
export function TripForm({ trip }: { trip?: Trip }) {
  const editing = trip && !trip.auto;
  const [state, action, pending] = useActionState<TripFormState, FormData>(editing ? updateTrip : createTrip, null);

  return (
    <form action={action} className="space-y-3">
      {editing && <input type="hidden" name="id" value={trip.id} />}
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Name">
          <Input name="name" required maxLength={80} defaultValue={trip?.name} placeholder="Pakistan 2026" className="w-56" />
        </Field>
        <Field label="From">
          <Input type="date" name="startDate" required defaultValue={trip?.startDate} />
        </Field>
        <Field label="To">
          <Input type="date" name="endDate" required defaultValue={trip?.endDate} />
        </Field>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving..." : editing ? "Save changes" : trip ? "Save as my trip" : "Add trip"}
        </Button>
      </div>
      {state && !state.ok && (
        <Notice tone="error" plain>
          {state.error}
        </Notice>
      )}
      {state?.ok && (
        <Notice tone="success" plain>
          {state.message}
        </Notice>
      )}
    </form>
  );
}
