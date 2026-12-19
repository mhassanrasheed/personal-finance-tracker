"use client";

import { useActionState } from "react";
import { linkPair, markUntracked, type TransferActionState, unlink } from "../server/actions";

const ACTIONS = { link: linkPair, untracked: markUntracked, unlink };

/** One small button that runs a transfer action and shows its result inline. */
export function TransferAction({
  action,
  fields,
  label,
  primary = false,
}: {
  action: keyof typeof ACTIONS;
  fields: Record<string, string>;
  label: string;
  primary?: boolean;
}) {
  const [state, run, pending] = useActionState<TransferActionState, FormData>(ACTIONS[action], null);
  return (
    <form action={run} className="inline-flex items-center gap-2">
      {Object.entries(fields).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <button
        type="submit"
        disabled={pending}
        className={
          primary
            ? "rounded-lg bg-brand-500 px-3 py-1 text-xs font-medium text-white hover:bg-brand-600 disabled:opacity-60"
            : "rounded-lg border border-zinc-300 px-3 py-1 text-xs hover:bg-zinc-50 disabled:opacity-60 dark:border-zinc-700 dark:hover:bg-zinc-800"
        }
      >
        {pending ? "Saving…" : label}
      </button>
      {state && !state.ok && <span className="text-xs text-red-600">{state.error}</span>}
    </form>
  );
}
