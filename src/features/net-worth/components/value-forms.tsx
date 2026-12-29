"use client";

import { useActionState } from "react";
import { Button, Field, formatMoney, Input, Notice } from "@/components/ui";
import { removeBalance, removeInvestmentValue, saveBalance, saveInvestmentValue, type ValueFormState } from "../server/actions";
import { dayName } from "./labels";

type Action = (prev: ValueFormState, form: FormData) => Promise<ValueFormState>;

function Problem({ state }: { state: ValueFormState }) {
  return state && !state.ok ? (
    <Notice tone="error" plain>
      {state.error}
    </Notice>
  ) : null;
}

function ValueForm({ action, hidden, amountLabel, today, children }: { action: Action; hidden?: Record<string, string>; amountLabel: string; today: string; children?: React.ReactNode }) {
  const [state, save, saving] = useActionState<ValueFormState, FormData>(action, null);
  return (
    <div className="space-y-3">
      <form action={save} className="flex flex-wrap items-end gap-3">
        {Object.entries(hidden ?? {}).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        {children}
        <Field label={amountLabel}>
          <Input name="amount" inputMode="decimal" placeholder="e.g. 1250.40" required className="w-36" />
        </Field>
        <Field label="On">
          <Input type="date" name="date" max={today} defaultValue={today} required className="w-44" />
        </Field>
        <Button type="submit" variant="secondary" disabled={saving}>
          {saving ? "Saving..." : "Save"}
        </Button>
      </form>
      <Problem state={state} />
    </div>
  );
}

function RemoveButton({ action, hidden, label }: { action: Action; hidden: Record<string, string>; label: string }) {
  const [state, remove, removing] = useActionState<ValueFormState, FormData>(action, null);
  return (
    <form action={remove}>
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <Button type="submit" variant="quiet" size="sm" disabled={removing} aria-label={label}>
        Remove
      </Button>
      <Problem state={state} />
    </form>
  );
}

function Entries({ entries }: { entries: { key: string; day: string; valueMinor: number; remove: React.ReactNode }[] }) {
  if (entries.length === 0) return null;
  return (
    <ul className="mt-4 max-w-md divide-y divide-line border-y border-line text-sm">
      {entries.map((e) => (
        <li key={e.key} className="flex items-center gap-4 py-1">
          <span className="flex-1 text-secondary">{dayName(e.day)}</span>
          <span className="tabular-nums">{formatMoney(e.valueMinor)}</span>
          {e.remove}
        </li>
      ))}
    </ul>
  );
}

/** Enter an account's balance, and the ones entered before. */
export function BalanceEntries({ accountId, name, today, entries }: { accountId: string; name: string; today: string; entries: { day: string; valueMinor: number }[] }) {
  return (
    <>
      <ValueForm action={saveBalance} hidden={{ account: accountId }} amountLabel="Balance" today={today} />
      <Entries
        entries={entries.map((e) => ({
          ...e,
          key: e.day,
          remove: <RemoveButton action={removeBalance} hidden={{ account: accountId, day: e.day }} label={`Remove the ${name} balance from ${dayName(e.day)}`} />,
        }))}
      />
    </>
  );
}

/** Enter what an investment is worth now, and the values entered before. */
export function InvestmentEntries({ name, today, entries }: { name: string; today: string; entries: { id: string; day: string; valueMinor: number }[] }) {
  return (
    <>
      <ValueForm action={saveInvestmentValue} hidden={{ name }} amountLabel="Worth" today={today} />
      <Entries entries={entries.map((e) => ({ ...e, key: e.id, remove: <RemoveButton action={removeInvestmentValue} hidden={{ id: e.id }} label={`Remove the ${name} value from ${dayName(e.day)}`} /> }))} />
    </>
  );
}

export function NewInvestment({ today }: { today: string }) {
  return (
    <ValueForm action={saveInvestmentValue} amountLabel="Worth" today={today}>
      <Field label="Name">
        <Input name="name" maxLength={60} placeholder="e.g. Trading 212" required className="w-48" />
      </Field>
    </ValueForm>
  );
}
