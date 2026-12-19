"use client";

import { useActionState, useState } from "react";
import { Button, Input, Notice } from "@/components/ui";
import { type BudgetFormState, saveBudget } from "../server/actions";

/** "350" or "350.50": a limit as it would be typed. */
const asTyped = (minor: number) => (minor / 100).toFixed(minor % 100 === 0 ? 0 : 2);

/**
 * A category's row with a button that swaps into a small form to set, change or remove its limit.
 * `children` is the row's content to the left of the button.
 */
export function LimitForm({ categoryId, name, limitMinor, children }: { categoryId: string; name: string; limitMinor: number | null; children: React.ReactNode }) {
  // "closed" (not "idle") after the form was open, so the button gets the focus back.
  const [mode, setMode] = useState<"idle" | "open" | "closed">("idle");
  const [state, action, pending] = useActionState<BudgetFormState, FormData>(async (prev, form) => {
    const next = await saveBudget(prev, form);
    if (next?.ok) setMode("closed");
    return next;
  }, null);
  const error = state && !state.ok ? state : null;

  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1">{children}</div>
        {mode !== "open" && (
          <Button
            variant={limitMinor === null ? "secondary" : "quiet"}
            size="sm"
            // A quiet button has no edge, so its text lines up with the card instead.
            className={limitMinor === null ? "" : "-mr-3"}
            autoFocus={mode === "closed"}
            aria-label={limitMinor === null ? `Set a budget for ${name}` : `Change the budget for ${name}`}
            onClick={() => setMode("open")}
          >
            {limitMinor === null ? "Set budget" : "Change"}
          </Button>
        )}
      </div>
      {mode === "open" && (
        <form
          action={action}
          className="mt-3"
          onKeyDown={(e) => {
            if (e.key === "Escape") setMode("closed");
          }}
        >
          <input type="hidden" name="categoryId" value={categoryId} />
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-sm text-secondary">
              <span>
                £ a month<span className="sr-only"> for {name}</span>
              </span>
              <Input
                name="limit"
                inputMode="decimal"
                autoComplete="off"
                autoFocus
                required
                maxLength={14}
                defaultValue={error ? error.limit : limitMinor === null ? "" : asTyped(limitMinor)}
                placeholder="350"
                aria-invalid={error ? true : undefined}
                className="w-28 tabular-nums"
              />
            </label>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving..." : "Save"}
            </Button>
            {limitMinor !== null && (
              <Button type="submit" name="intent" value="remove" formNoValidate variant="secondary" disabled={pending}>
                Remove
              </Button>
            )}
            <Button variant="quiet" onClick={() => setMode("closed")}>
              Cancel
            </Button>
          </div>
          {error && (
            <Notice tone="error" plain className="mt-2">
              {error.error}
            </Notice>
          )}
        </form>
      )}
    </>
  );
}
