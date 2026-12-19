"use client";

import { startTransition, useActionState, useId, useRef } from "react";
import { Button, Field, Input, Select } from "@/components/ui";
import { LOAN_TYPES, type LoanType } from "@/domain/model/values";
import { saveLoanEntry, type LoanFormState } from "../server/actions";
import { FormNotice } from "./form-notice";
import { TYPE_LABELS } from "./format";

export interface EntryValues {
  id: string;
  date: string;
  type: LoanType;
  /** In pounds, e.g. "250.00". */
  amount: string;
  note: string;
}

/** Adds an entry by hand, or edits one when `entry` is given. `names` are offered while typing who it was with. */
export function LoanEntryForm({ person, names = [], entry, today }: { person?: string; names?: string[]; entry?: EntryValues; today: string }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState<LoanFormState, FormData>(async (previous, form) => {
    const result = await saveLoanEntry(previous, form);
    // Only a saved new entry clears the form: after a mistake, what you typed stays.
    if (result?.ok && !entry) formRef.current?.reset();
    return result;
  }, null);
  const listId = useId();
  return (
    <form
      ref={formRef}
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        startTransition(() => action(form));
      }}
      className="space-y-3 text-sm"
    >
      {entry && <input type="hidden" name="id" value={entry.id} />}
      <div className="grid grid-cols-2 items-end gap-3 sm:flex sm:flex-wrap">
        {person && !entry ? (
          <input type="hidden" name="person" value={person} />
        ) : (
          <Field label="Person" className="col-span-2">
            <Input name="person" required maxLength={80} defaultValue={person} list={names.length ? listId : undefined} autoComplete="off" className="w-full sm:w-48" />
            {names.length > 0 && (
              <datalist id={listId}>
                {names.map((n) => (
                  <option key={n} value={n} />
                ))}
              </datalist>
            )}
          </Field>
        )}
        <Field label="What happened" className="col-span-2">
          <Select name="type" defaultValue={entry?.type ?? "lent"} className="w-full sm:w-48">
            {LOAN_TYPES.map((t) => (
              <option key={t} value={t}>
                {TYPE_LABELS[t]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Amount (£)">
          <Input name="amount" required inputMode="decimal" defaultValue={entry?.amount} className="w-full sm:w-28" />
        </Field>
        <Field label="Date">
          <Input type="date" name="date" required max={today} defaultValue={entry?.date ?? today} />
        </Field>
        <Field label="Note (optional)" className="col-span-2">
          <Input name="note" maxLength={200} defaultValue={entry?.note} className="w-full sm:w-48" />
        </Field>
        <Button type="submit" disabled={pending} className="col-span-2">
          {pending ? "Saving..." : entry ? "Save changes" : "Add entry"}
        </Button>
      </div>
      <FormNotice state={state} />
    </form>
  );
}
