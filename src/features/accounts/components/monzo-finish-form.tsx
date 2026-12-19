"use client";

import { CheckCircle2, Smartphone } from "lucide-react";
import { useActionState } from "react";
import { Button } from "@/components/ui";
import { type ConnectState, finishMonzo } from "../server/actions";
import { Feedback } from "./starling-connect-form";

/** Shown after the Monzo sign-in, until the first sync succeeds. */
export function MonzoFinishForm({ connectionId }: { connectionId: string }) {
  const [state, action, pending] = useActionState<ConnectState, FormData>(finishMonzo, null);

  return (
    <div className="mt-4 space-y-3 rounded-lg bg-warning-soft p-4 text-sm text-warning">
      <p className="flex items-start gap-2">
        <Smartphone className="mt-0.5 size-4 shrink-0" />
        Open the Monzo app and approve access for this app. Then press Finish within 5 minutes: that is the only time Monzo
        shares more than the last 90 days.
      </p>
      <form action={action}>
        <input type="hidden" name="connectionId" value={connectionId} />
        <Button type="submit" disabled={pending}>
          <CheckCircle2 className="size-4" />
          {pending ? "Syncing your history..." : "Finish connecting"}
        </Button>
      </form>
      <Feedback state={state} />
    </div>
  );
}
