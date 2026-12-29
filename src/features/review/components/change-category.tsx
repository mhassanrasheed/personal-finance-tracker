"use client";

import { useActionState } from "react";
import { Button, Select } from "@/components/ui";
import { changeCategory, type ChangeCategoryState } from "../server/actions";

export interface CategoryChoice {
  id: string;
  label: string;
}

/**
 * A small "Change" control for one transaction: pick a category, and optionally file every
 * payment to the same shop that way too. Shown wherever a transaction is listed.
 */
export function ChangeCategory({
  transactionId,
  categoryId,
  label,
  categories,
  verb = "change",
  children,
}: {
  transactionId: string;
  categoryId: string | null;
  /** What the row shows today, e.g. "Groceries". */
  label: React.ReactNode;
  categories: readonly CategoryChoice[];
  /** What opening it offers. */
  verb?: string;
  /** Shown under the form when open. */
  children?: React.ReactNode;
}) {
  const [state, action, pending] = useActionState<ChangeCategoryState, FormData>(changeCategory, null);
  return (
    <details className="group text-xs">
      <summary className="flex cursor-pointer list-none gap-1 py-1 text-secondary hover:text-accent md:block md:py-0.5 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 truncate md:whitespace-normal">{label}</span>{" "}
        <span className="shrink-0 text-accent group-open:hidden">· {verb}</span>
      </summary>
      <form action={action} className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
        <input type="hidden" name="transactionId" value={transactionId} />
        <Select name="category" required defaultValue={categoryId ?? ""} aria-label="New category" controlSize="sm">
          <option value="" disabled>
            Pick a category
          </option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </Select>
        <label className="flex items-center gap-2 text-secondary">
          <input type="checkbox" name="remember" className="size-4" /> Every payment to this shop
        </label>
        <Button type="submit" disabled={pending} size="sm">
          {pending ? "Saving..." : "Save"}
        </Button>
        {state && (
          <span role="status" className={state.ok ? "text-positive" : "text-negative"}>
            {state.ok ? state.message : state.error}
          </span>
        )}
      </form>
      {children}
    </details>
  );
}
