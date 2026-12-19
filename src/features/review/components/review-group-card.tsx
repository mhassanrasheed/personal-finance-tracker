"use client";

import { Check } from "lucide-react";
import { useActionState } from "react";
import { Button, Money, Notice, Select } from "@/components/ui";
import type { CategoryOption, ReviewGroup } from "@/domain/review";
import { KIND_LABELS } from "@/domain/transactions";
import { resolveGroup, type ResolveState } from "../server/actions";

const KIND_CHOICES = Object.entries(KIND_LABELS) as [ReviewGroup["kind"], string][];

function dateRange(g: ReviewGroup) {
  const f = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  return g.firstDate === g.lastDate ? f(g.lastDate) : `${f(g.firstDate)} to ${f(g.lastDate)}`;
}

export function ReviewGroupCard({ group, categories }: { group: ReviewGroup; categories: CategoryOption[] }) {
  const [state, action, pending] = useActionState<ResolveState, FormData>(resolveGroup, null);
  const isShop = group.key.startsWith("m:");

  if (state?.ok) {
    return (
      <li role="status" className="flex items-center gap-2 rounded-xl bg-positive-soft p-4 text-sm text-positive">
        <Check className="size-4 shrink-0" />
        <span>
          <span className="font-medium">{group.name}</span>: {state.message}
        </span>
      </li>
    );
  }

  return (
    <li className="rounded-xl border border-line bg-surface p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <p className="font-medium">{group.name}</p>
          <p className="text-xs text-muted">
            {group.count} transaction{group.count === 1 ? "" : "s"} · {dateRange(group)} · {group.accounts.join(", ")}
          </p>
        </div>
        <p className="text-sm">
          {Object.entries(group.totals).map(([cur, minor]) => (
            <Money key={cur} minor={minor} currency={cur} className="ml-3" />
          ))}
        </p>
      </div>

      <ul className="mt-3 space-y-1 text-xs text-muted">
        {group.samples.map((s) => (
          <li key={s.id} className="flex justify-between gap-3">
            <span className="truncate">
              {s.localDate} · {s.description}
            </span>
            <Money minor={s.amountMinor} currency={s.currency} />
          </li>
        ))}
        {group.count > group.samples.length && <li>and {group.count - group.samples.length} more</li>}
      </ul>

      <form action={action} className="mt-4 flex flex-wrap items-center gap-3">
        <input type="hidden" name="group" value={group.key} />
        <input type="hidden" name="currentKind" value={group.kind} />
        <Select name="category" required defaultValue="" aria-label="Category">
          <option value="" disabled>
            Choose a category
          </option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.parentName ? `${c.parentName} › ${c.name}` : c.name}
            </option>
          ))}
        </Select>
        <Select name="kind" defaultValue={group.kind} aria-label="Type">
          {KIND_CHOICES.map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </Select>
        {isShop && (
          <label className="flex items-center gap-2 text-sm text-secondary">
            <input type="checkbox" name="remember" defaultChecked className="size-4" />
            Always file this shop here
          </label>
        )}
        <Button type="submit" disabled={pending}>
          {pending ? "Saving..." : group.count === 1 ? "Save" : `Save all ${group.count}`}
        </Button>
      </form>

      {state && !state.ok && (
        <Notice tone="error" plain className="mt-3">
          {state.error}
        </Notice>
      )}
    </li>
  );
}
