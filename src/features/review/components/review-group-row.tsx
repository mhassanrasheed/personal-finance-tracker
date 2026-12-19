"use client";

import { useActionState } from "react";
import { Button, Field, Money, Notice, Select } from "@/components/ui";
import type { CategoryOption, ReviewGroup } from "@/domain/review";
import { KIND_LABELS } from "@/domain/transactions";
import { resolveGroup, type ResolveState } from "../server/actions";

const KIND_CHOICES = Object.entries(KIND_LABELS) as [ReviewGroup["kind"], string][];
const dayMonth = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const shortDay = (d: string) => dayMonth.format(new Date(`${d}T00:00:00Z`));

const dateRange = (g: ReviewGroup) => (g.firstDate === g.lastDate ? shortDay(g.lastDate) : `${shortDay(g.firstDate)} to ${shortDay(g.lastDate)}`);

/** One shop's (or one payment's) transactions, filed together with one choice. */
export function ReviewGroupRow({ group, categories }: { group: ReviewGroup; categories: CategoryOption[] }) {
  const [state, action, pending] = useActionState<ResolveState, FormData>(resolveGroup, null);
  const isShop = group.key.startsWith("m:");

  if (state?.ok) {
    return (
      <li className="p-4 sm:px-5">
        <Notice tone="success" plain>
          <span className="font-medium">{group.name}</span>: {state.message}
        </Notice>
      </li>
    );
  }

  return (
    <li className="p-4 sm:px-5">
      <div className="flex items-baseline justify-between gap-4 text-sm">
        <div className="min-w-0">
          <h3 className="font-medium break-words">{group.name}</h3>
          <p className="mt-0.5 text-xs text-muted">
            {group.count > 1 && `${group.count} transactions · `}
            {dateRange(group)} · {group.accounts.join(", ")}
          </p>
        </div>
        <p className="shrink-0 text-right">
          {Object.entries(group.totals).map(([cur, minor]) => (
            <Money key={cur} minor={minor} currency={cur} className="block" />
          ))}
        </p>
      </div>

      <form action={action} className="mt-3">
        <input type="hidden" name="group" value={group.key} />
        <input type="hidden" name="currentKind" value={group.kind} />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <Select name="category" required defaultValue="" aria-label={`Category for ${group.name}`} className={isShop ? "w-full sm:w-72" : "min-w-0 flex-1 sm:w-72 sm:flex-none"}>
            <option value="" disabled>
              Choose a category
            </option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.parentName ? `${c.parentName} › ${c.name}` : c.name}
              </option>
            ))}
          </Select>
          {isShop && (
            <label className="flex items-center gap-2 text-sm text-secondary">
              <input type="checkbox" name="remember" defaultChecked className="size-4" />
              Every payment to this shop
            </label>
          )}
          <Button type="submit" variant="secondary" disabled={pending} className="ml-auto">
            {pending ? "Saving..." : group.count === 1 ? "Save" : `Save all ${group.count}`}
          </Button>
        </div>

        {/* Folded away, but the type is still sent with the form. */}
        <details className="mt-2 text-sm">
          <summary className="w-fit cursor-pointer py-1 text-xs text-secondary hover:text-ink">{group.count === 1 ? "Details and type" : "Payments and type"}</summary>
          <ul className="mt-2 space-y-1 text-xs text-muted">
            {group.samples.map((s) => (
              <li key={s.id} className="flex justify-between gap-4">
                <span className="min-w-0 truncate">
                  {shortDay(s.localDate)} · {s.description}
                </span>
                <Money minor={s.amountMinor} currency={s.currency} />
              </li>
            ))}
            {group.count > group.samples.length && <li>and {group.count - group.samples.length} more</li>}
          </ul>
          <Field label="Type" className="mt-3 w-full sm:w-72">
            <Select name="kind" defaultValue={group.kind}>
              {KIND_CHOICES.map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
        </details>
      </form>

      {state && !state.ok && (
        <Notice tone="error" plain className="mt-3">
          {state.error}
        </Notice>
      )}
    </li>
  );
}
