"use client";

import { useActionState } from "react";
import { changeCategory, type ChangeCategoryState } from "../server/actions";

export interface CategoryChoice {
  id: string;
  label: string;
}

const field = "rounded-lg border border-zinc-300 bg-white px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-900";

/**
 * A small "Change" control for one transaction: pick a category, and optionally file every
 * payment to the same shop that way too. Shown wherever a transaction is listed.
 */
export function ChangeCategory({
  transactionId,
  categoryId,
  label,
  categories,
}: {
  transactionId: string;
  categoryId: string | null;
  /** What the row shows today, e.g. "Other · to review". */
  label: string;
  categories: readonly CategoryChoice[];
}) {
  const [state, action, pending] = useActionState<ChangeCategoryState, FormData>(changeCategory, null);
  return (
    <details className="group text-xs">
      <summary className="cursor-pointer list-none text-zinc-600 hover:text-brand-600 dark:text-zinc-400">
        {label} <span className="text-brand-600 group-open:hidden">· change</span>
      </summary>
      <form action={action} className="mt-2 flex flex-wrap items-center gap-2">
        <input type="hidden" name="transactionId" value={transactionId} />
        <select name="category" required defaultValue={categoryId ?? ""} aria-label="New category" className={field}>
          <option value="" disabled>
            Pick a category
          </option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-1 text-zinc-500">
          <input type="checkbox" name="remember" /> Every payment to this shop
        </label>
        <button type="submit" disabled={pending} className="rounded-lg bg-brand-500 px-3 py-1 font-medium text-white hover:bg-brand-600 disabled:opacity-60">
          {pending ? "Saving…" : "Save"}
        </button>
        {state && (
          <span role="status" className={state.ok ? "text-emerald-600" : "text-red-600"}>
            {state.ok ? state.message : state.error}
          </span>
        )}
      </form>
    </details>
  );
}
