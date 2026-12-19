"use client";

import { startTransition, useActionState } from "react";
import { Button, Field, Input, Notice } from "@/components/ui";
import type { RecurringKind } from "@/domain/model/values";
import { type RecurringFormState, saveRecurringKind, saveRecurringName } from "../server/actions";

/** Only mistakes need words: a saved change shows in the list. */
function Mistake({ state }: { state: RecurringFormState }) {
  return state && !state.ok ? (
    <Notice tone="error" plain>
      {state.error}
    </Notice>
  ) : null;
}

export interface KindChoice {
  value: RecurringKind | "auto";
  label: string;
}

/** Buttons that say what a payment is. */
export function KindForm({ id, name, choices }: { id: string; name: string; choices: KindChoice[] }) {
  const [state, action, pending] = useActionState<RecurringFormState, FormData>(saveRecurringKind, null);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="id" value={id} />
      <div role="group" aria-label={`What ${name} is`} className="flex flex-wrap gap-2">
        {choices.map((c) => (
          <Button key={c.value} type="submit" name="kind" value={c.value} variant="secondary" size="sm" disabled={pending}>
            {c.label}
          </Button>
        ))}
      </div>
      <Mistake state={state} />
    </form>
  );
}

export function RenameForm({ id, name, payee }: { id: string; name: string; payee: string }) {
  const [state, action, pending] = useActionState<RecurringFormState, FormData>(saveRecurringName, null);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        startTransition(() => action(form));
      }}
      className="space-y-2"
    >
      <input type="hidden" name="id" value={id} />
      <div className="flex max-w-sm items-end gap-2">
        <Field label="Name" className="min-w-0 flex-1">
          <Input key={name} name="name" maxLength={80} defaultValue={name} placeholder={payee} autoComplete="off" className="w-full" />
        </Field>
        <Button type="submit" variant="secondary" disabled={pending}>
          {pending ? "Saving..." : "Rename"}
        </Button>
      </div>
      <Mistake state={state} />
    </form>
  );
}
