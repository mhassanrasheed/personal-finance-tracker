"use client";

import { RefreshCw, Unplug } from "lucide-react";
import { useActionState } from "react";
import { type ConnectState, disconnectConnection, syncNow } from "../server/actions";
import { Feedback } from "./starling-connect-form";

export function ConnectionActions({
  connectionId,
  integration,
  canSync,
  canDisconnect,
}: {
  connectionId: string;
  integration: string;
  canSync: boolean;
  canDisconnect: boolean;
}) {
  const [state, action, pending] = useActionState<ConnectState, FormData>(syncNow, null);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {canSync && (
          <form action={action}>
            <input type="hidden" name="connectionId" value={connectionId} />
            <input type="hidden" name="integration" value={integration} />
            <button
              type="submit"
              disabled={pending}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 px-3 py-1.5 text-sm hover:bg-zinc-50 disabled:opacity-60 dark:border-zinc-700 dark:hover:bg-zinc-800"
            >
              <RefreshCw className={`size-3.5 ${pending ? "animate-spin" : ""}`} />
              {pending ? "Syncing..." : "Sync now"}
            </button>
          </form>
        )}
        {canDisconnect && (
          <form action={disconnectConnection}>
            <input type="hidden" name="connectionId" value={connectionId} />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm text-zinc-500 hover:bg-zinc-50 hover:text-red-600 dark:hover:bg-zinc-800"
            >
              <Unplug className="size-3.5" />
              Disconnect
            </button>
          </form>
        )}
      </div>
      <Feedback state={state} />
    </div>
  );
}
