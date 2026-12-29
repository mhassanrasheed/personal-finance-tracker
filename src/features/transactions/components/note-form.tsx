"use client";

import { useActionState } from "react";
import { Button, Input } from "@/components/ui";
import { MAX_NOTE } from "@/domain/transactions";
import { type NoteState, saveNote } from "../server/actions";

/** Your note on one payment. Saved empty, it goes. */
export function NoteForm({ transactionId, name, note }: { transactionId: string; name: string; note: string | null }) {
  const [state, action, pending] = useActionState<NoteState, FormData>(saveNote, null);
  return (
    <form action={action} className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
      <input type="hidden" name="transactionId" value={transactionId} />
      <Input name="note" controlSize="sm" defaultValue={note ?? ""} maxLength={MAX_NOTE} placeholder="Write a note" aria-label={`Note on ${name}`} autoComplete="off" className="w-full max-w-sm" />
      <Button type="submit" size="sm" variant="secondary" disabled={pending}>
        {pending ? "Saving..." : "Save note"}
      </Button>
      {state && (
        <span role="status" className={state.ok ? "text-positive" : "text-negative"}>
          {state.ok ? state.message : state.error}
        </span>
      )}
    </form>
  );
}
