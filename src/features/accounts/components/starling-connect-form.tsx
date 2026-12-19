"use client";

import { KeyRound } from "lucide-react";
import { useActionState } from "react";
import { Button, Input, Notice } from "@/components/ui";
import { type ConnectState, connectStarling } from "../server/actions";

export function StarlingConnectForm({ scopes, reconnect }: { scopes: readonly string[]; reconnect: boolean }) {
  const [state, action, pending] = useActionState<ConnectState, FormData>(connectStarling, null);

  return (
    <div className="space-y-3">
      <form action={action} className="flex flex-wrap items-center gap-3">
        <Input
          type="password"
          name="token"
          required
          autoComplete="off"
          spellCheck={false}
          placeholder="Personal access token"
          aria-label="Starling personal access token"
          className="min-w-64 flex-1 font-mono"
        />
        <Button type="submit" disabled={pending}>
          <KeyRound className="size-4" />
          {pending ? "Connecting..." : reconnect ? "Replace token" : "Connect Starling"}
        </Button>
      </form>
      <p className="text-xs text-muted">
        Create a token in the Starling developer portal under Personal Access, with only these read permissions:{" "}
        {scopes.map((s, i) => (
          <span key={s}>
            <code className="font-mono wrap-anywhere">{s}</code>
            {i < scopes.length - 1 ? ", " : "."}
          </span>
        ))}{" "}
        The token is checked with Starling, then stored encrypted on this computer. It is never shown again.
      </p>
      <Feedback state={state} />
    </div>
  );
}

export function Feedback({ state }: { state: ConnectState }) {
  if (!state) return null;
  return state.ok ? (
    <Notice tone="success">
      {state.message}
    </Notice>
  ) : (
    <Notice tone="error">
      {state.error}
    </Notice>
  );
}
