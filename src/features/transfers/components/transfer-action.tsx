"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui";
import { linkPair, markUntracked, notATransfer, type TransferActionState, undoAuto, unlink } from "../server/actions";

const ACTIONS = { link: linkPair, untracked: markUntracked, unlink, undoAuto, notATransfer };

/** One small button that runs a transfer action and shows its result inline. */
export function TransferAction({
  action,
  fields,
  label,
  quiet = false,
}: {
  action: keyof typeof ACTIONS;
  fields: Record<string, string>;
  label: string;
  quiet?: boolean;
}) {
  const [state, run, pending] = useActionState<TransferActionState, FormData>(ACTIONS[action], null);
  return (
    <form action={run} className="inline-flex items-center gap-2">
      {Object.entries(fields).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <Button type="submit" disabled={pending} size="sm" variant={quiet ? "quiet" : "secondary"} className={quiet ? "-ml-3" : ""}>
        {pending ? "Saving..." : label}
      </Button>
      {state && !state.ok && <span className="text-xs text-negative">{state.error}</span>}
    </form>
  );
}
