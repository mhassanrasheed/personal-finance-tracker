"use client";

import { useActionState } from "react";
import { Button, Field, Input, Notice } from "@/components/ui";
import { removeCardStatement, saveCardStatement, type StatementFormState } from "../server/actions";

/** Sets the balance from a statement: what you owed at the end of a day. */
export function StatementForm({ accountId, today, hasStatement }: { accountId: string; today: string; hasStatement: boolean }) {
  const [state, save, saving] = useActionState<StatementFormState, FormData>(saveCardStatement, null);
  const [removed, remove, removing] = useActionState<StatementFormState, FormData>(removeCardStatement, null);
  const error = (state && !state.ok && state.error) || (removed && !removed.ok && removed.error);
  return (
    <div className="space-y-3">
      <form action={save} className="flex flex-wrap items-end gap-3">
        <input type="hidden" name="account" value={accountId} />
        <Field label="Statement date">
          <Input type="date" name="date" max={today} required className="w-44" />
        </Field>
        <Field label="You owed">
          <Input name="owed" inputMode="decimal" placeholder="e.g. 1250.40" required className="w-36" />
        </Field>
        <Button type="submit" variant="secondary" disabled={saving}>
          {saving ? "Saving..." : "Save"}
        </Button>
      </form>
      {hasStatement && (
        <form action={remove}>
          <input type="hidden" name="account" value={accountId} />
          <Button type="submit" variant="quiet" size="sm" disabled={removing}>
            Remove the statement balance
          </Button>
        </form>
      )}
      {error && (
        <Notice tone="error" plain>
          {error}
        </Notice>
      )}
    </div>
  );
}
