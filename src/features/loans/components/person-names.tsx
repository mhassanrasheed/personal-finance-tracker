"use client";

import { useActionState } from "react";
import { Button, Card, Field, Input, Select } from "@/components/ui";
import { type LoanFormState, mergeLoanPeople, renameLoanPerson, separateLoanName } from "../server/actions";
import { FormNotice } from "./form-notice";

function RenameForm({ id, name }: { id: string; name: string }) {
  const [state, action, pending] = useActionState<LoanFormState, FormData>(renameLoanPerson, null);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="id" value={id} />
      <div className="flex items-end gap-2">
        <Field label="Name" className="min-w-0 flex-1">
          <Input key={name} name="name" required maxLength={80} defaultValue={name} autoComplete="off" className="w-full" />
        </Field>
        <Button type="submit" variant="secondary" disabled={pending}>
          {pending ? "Saving..." : "Rename"}
        </Button>
      </div>
      <FormNotice state={state} />
    </form>
  );
}

function MergeForm({ id, others }: { id: string; others: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState<LoanFormState, FormData>(mergeLoanPeople, null);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="id" value={id} />
      <div className="flex items-end gap-2">
        <Field label="Same person as" className="min-w-0 flex-1">
          <Select name="into" required defaultValue="" className="w-full">
            <option value="" disabled>
              Pick a person
            </option>
            {others.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </Select>
        </Field>
        <Button type="submit" variant="secondary" disabled={pending}>
          {pending ? "Merging..." : "Merge"}
        </Button>
      </div>
      <FormNotice state={state} />
    </form>
  );
}

function NameList({ id, names }: { id: string; names: { key: string; name: string; separable: boolean }[] }) {
  const [state, action, pending] = useActionState<LoanFormState, FormData>(separateLoanName, null);
  return (
    <div className="mt-5 border-t border-line pt-4 text-sm">
      <h3 className="text-secondary">Names on their payments</h3>
      <ul className="mt-1">
        {names.map((n) => (
          <li key={n.key} className="flex min-h-9 items-center justify-between gap-4">
            <span className="min-w-0 break-words">{n.name}</span>
            {n.separable && (
              <form action={action}>
                <input type="hidden" name="id" value={id} />
                <input type="hidden" name="key" value={n.key} />
                <Button type="submit" variant="quiet" size="sm" disabled={pending} aria-label={`Separate ${n.name}`}>
                  Separate
                </Button>
              </form>
            )}
          </li>
        ))}
      </ul>
      <FormNotice state={state} />
    </div>
  );
}

/** Who this is: rename them, merge two spellings of one person, or separate a name again. */
export function PersonNames({
  id,
  name,
  names,
  others,
}: {
  id: string;
  name: string;
  names: { key: string; name: string; separable: boolean }[];
  others: { id: string; name: string }[];
}) {
  return (
    <Card>
      <h2 className="text-sm font-medium">Name</h2>
      <p className="mt-1 mb-4 max-w-2xl text-sm text-muted">Changes apply to every payment with these names, later ones too.</p>
      <div className="grid gap-4 md:grid-cols-2 md:gap-8">
        <RenameForm id={id} name={name} />
        {others.length > 0 && <MergeForm id={id} others={others} />}
      </div>
      {names.some((n) => n.name !== name) && <NameList id={id} names={names} />}
    </Card>
  );
}
