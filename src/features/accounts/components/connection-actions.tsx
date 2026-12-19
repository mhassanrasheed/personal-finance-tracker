"use client";

import { RefreshCw } from "lucide-react";
import { useActionState, useState } from "react";
import { Button, buttonClass } from "@/components/ui";
import { type ConnectState, disconnectConnection, syncNow } from "../server/actions";
import { Feedback } from "./feedback";

/** Asks before disconnecting. Focus starts on the safe choice, and Escape takes it. */
function ConfirmDisconnect({ connectionId, bank, onCancel }: { connectionId: string; bank: string; onCancel: () => void }) {
  const [state, action, pending] = useActionState<ConnectState, FormData>(disconnectConnection, null);
  return (
    <form
      action={action}
      role="group"
      aria-label={`Disconnect ${bank}?`}
      onKeyDown={(e) => {
        if (e.key === "Escape" && !pending) onCancel();
      }}
      className="rounded-lg bg-raised p-4 text-sm"
    >
      <input type="hidden" name="connectionId" value={connectionId} />
      <p className="font-medium">Disconnect {bank}?</p>
      <p className="mt-1 text-secondary">It stops syncing and its saved access is deleted. Your accounts and transactions stay. You can connect it again later.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button type="submit" variant="danger" disabled={pending}>
          {pending ? "Disconnecting..." : `Disconnect ${bank}`}
        </Button>
        <Button variant="secondary" onClick={onCancel} disabled={pending} autoFocus>
          Keep it connected
        </Button>
      </div>
      <div className="mt-3 empty:hidden">{!state?.ok && <Feedback state={state} />}</div>
    </form>
  );
}

/** Sync now or reconnect, and disconnect, for a bank that is connected. */
export function ConnectionActions({
  connectionId,
  integration,
  bank,
  canSync,
  reconnectHref,
}: {
  connectionId: string;
  integration: string;
  bank: string;
  canSync: boolean;
  /** Set when the bank has to be connected again before it can sync. */
  reconnectHref?: string;
}) {
  const [state, action, pending] = useActionState<ConnectState, FormData>(syncNow, null);
  const [step, setStep] = useState<"idle" | "asking" | "kept">("idle");

  return (
    <div className="mt-4 space-y-3">
      {step === "asking" ? (
        <ConfirmDisconnect connectionId={connectionId} bank={bank} onCancel={() => setStep("kept")} />
      ) : (
        <div className="flex flex-wrap gap-2">
          {reconnectHref && (
            <a href={reconnectHref} className={buttonClass()}>
              Reconnect {bank}
            </a>
          )}
          {canSync && (
            <form action={action}>
              <input type="hidden" name="connectionId" value={connectionId} />
              <input type="hidden" name="integration" value={integration} />
              <Button type="submit" disabled={pending} variant="secondary">
                <RefreshCw className={`size-4 ${pending ? "animate-spin" : ""}`} aria-hidden />
                {pending ? "Syncing..." : "Sync now"}
              </Button>
            </form>
          )}
          <Button variant="quiet" onClick={() => setStep("asking")} disabled={pending} autoFocus={step === "kept"} className="first:-ml-4">
            Disconnect
          </Button>
        </div>
      )}
      <Feedback state={state} />
    </div>
  );
}
