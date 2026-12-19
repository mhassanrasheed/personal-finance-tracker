"use client";

import { Check, TriangleAlert } from "lucide-react";
import { useActionState } from "react";
import { Money } from "@/components/ui";
import type { CategoryOption, ReviewGroup } from "@/domain/review";
import { KIND_LABELS } from "@/domain/transactions";
import { resolveGroup, type ResolveState } from "../server/actions";

const KIND_CHOICES = Object.entries(KIND_LABELS) as [ReviewGroup["kind"], string][];
const field = "rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900";

function dateRange(g: ReviewGroup) {
  const f = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  return g.firstDate === g.lastDate ? f(g.lastDate) : `${f(g.firstDate)} to ${f(g.lastDate)}`;
}

export function ReviewGroupCard({ group, categories }: { group: ReviewGroup; categories: CategoryOption[] }) {
  const [state, action, pending] = useActionState<ResolveState, FormData>(resolveGroup, null);
  const isShop = group.key.startsWith("m:");

  if (state?.ok) {
    return (
      <li role="status" className="flex items-center gap-2 rounded-2xl bg-emerald-50 p-4 text-sm text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300">
        <Check className="size-4 shrink-0" />
        <span>
          <span className="font-medium">{group.name}</span>: {state.message}
        </span>
      </li>
    );
  }

  return (
    <li className="rounded-2xl border border-zinc-200 p-4 dark:border-zinc-800">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <p className="font-medium">{group.name}</p>
          <p className="text-xs text-zinc-500">
            {group.count} transaction{group.count === 1 ? "" : "s"} · {dateRange(group)} · {group.accounts.join(", ")}
          </p>
        </div>
        <p className="text-sm">
          {Object.entries(group.totals).map(([cur, minor]) => (
            <Money key={cur} minor={minor} currency={cur} className="ml-3" />
          ))}
        </p>
      </div>

      <ul className="mt-3 space-y-1 text-xs text-zinc-500">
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
        <select name="category" required defaultValue="" aria-label="Category" className={field}>
          <option value="" disabled>
            Choose a category
          </option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.parentName ? `${c.parentName} › ${c.name}` : c.name}
            </option>
          ))}
        </select>
        <select name="kind" defaultValue={group.kind} aria-label="Type" className={field}>
          {KIND_CHOICES.map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>
        {isShop && (
          <label className="flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-400">
            <input type="checkbox" name="remember" defaultChecked className="size-4" />
            Always file this shop here
          </label>
        )}
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white hover:bg-brand-600 disabled:opacity-60"
        >
          {pending ? "Saving..." : group.count === 1 ? "Save" : `Save all ${group.count}`}
        </button>
      </form>

      {state && !state.ok && (
        <p role="alert" className="mt-3 flex items-start gap-2 text-sm text-red-700 dark:text-red-400">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" />
          {state.error}
        </p>
      )}
    </li>
  );
}
