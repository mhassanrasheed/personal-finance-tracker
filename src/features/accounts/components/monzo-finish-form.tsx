"use client";

import { CheckCircle2, Smartphone } from "lucide-react";
import { useActionState } from "react";
import { type ConnectState, finishMonzo } from "../server/actions";
import { Feedback } from "./starling-connect-form";

/** Shown after the Monzo sign-in, until the first sync succeeds. */
export function MonzoFinishForm({ connectionId }: { connectionId: string }) {
  const [state, action, pending] = useActionState<ConnectState, FormData>(finishMonzo, null);

  return (
    <div className="mt-4 space-y-3 rounded-xl bg-amber-50 p-4 text-sm text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
      <p className="flex items-start gap-2">
        <Smartphone className="mt-0.5 size-4 shrink-0" />
        Open the Monzo app and approve access for this app. Then press Finish within 5 minutes: that is the only time Monzo
        shares more than the last 90 days.
      </p>
      <form action={action}>
        <input type="hidden" name="connectionId" value={connectionId} />
        <button
          type="submit"
          disabled={pending}
          className="inline-flex items-center gap-2 rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white hover:bg-brand-600 disabled:opacity-60"
        >
          <CheckCircle2 className="size-4" />
          {pending ? "Syncing your history..." : "Finish connecting"}
        </button>
      </form>
      <Feedback state={state} />
    </div>
  );
}
