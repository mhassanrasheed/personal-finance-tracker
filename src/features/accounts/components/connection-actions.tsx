"use client";

import { RefreshCw, Unplug } from "lucide-react";
import { useActionState } from "react";
import { Button } from "@/components/ui";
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
            <Button type="submit" disabled={pending} variant="secondary">
              <RefreshCw className={`size-4 ${pending ? "animate-spin" : ""}`} />
              {pending ? "Syncing..." : "Sync now"}
            </Button>
          </form>
        )}
        {canDisconnect && (
          <form action={disconnectConnection}>
            <input type="hidden" name="connectionId" value={connectionId} />
            <Button type="submit" variant="quiet">
              <Unplug className="size-4" />
              Disconnect
            </Button>
          </form>
        )}
      </div>
      <Feedback state={state} />
    </div>
  );
}
