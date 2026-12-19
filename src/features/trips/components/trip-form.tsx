"use client";

import { TriangleAlert } from "lucide-react";
import { useActionState } from "react";
import type { Trip } from "@/domain/trips";
import { createTrip, type TripFormState, updateTrip } from "../server/actions";

const field = "rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900";

/** Adds a trip, or edits one when `trip` is given. A found trip is saved as a new trip of yours. */
export function TripForm({ trip }: { trip?: Trip }) {
  const editing = trip && !trip.auto;
  const [state, action, pending] = useActionState<TripFormState, FormData>(editing ? updateTrip : createTrip, null);

  return (
    <form action={action} className="space-y-3">
      {editing && <input type="hidden" name="id" value={trip.id} />}
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-zinc-600 dark:text-zinc-400">Name</span>
          <input name="name" required maxLength={80} defaultValue={trip?.name} placeholder="Pakistan 2026" className={`${field} w-56`} />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-zinc-600 dark:text-zinc-400">From</span>
          <input type="date" name="startDate" required defaultValue={trip?.startDate} className={field} />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-zinc-600 dark:text-zinc-400">To</span>
          <input type="date" name="endDate" required defaultValue={trip?.endDate} className={field} />
        </label>
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white hover:bg-brand-600 disabled:opacity-60"
        >
          {pending ? "Saving..." : editing ? "Save changes" : trip ? "Save as my trip" : "Add trip"}
        </button>
      </div>
      {state && !state.ok && (
        <p role="alert" className="flex items-start gap-2 text-sm text-red-700 dark:text-red-400">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" />
          {state.error}
        </p>
      )}
      {state?.ok && (
        <p role="status" className="text-sm text-emerald-700 dark:text-emerald-400">
          {state.message}
        </p>
      )}
    </form>
  );
}
