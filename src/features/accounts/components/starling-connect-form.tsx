"use client";

import { useActionState } from "react";
import { Button, Input } from "@/components/ui";
import { type ConnectState, connectStarling } from "../server/actions";
import { Feedback } from "./feedback";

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
          className="w-full min-w-0 sm:w-auto sm:flex-1"
        />
        <Button type="submit" variant="secondary" disabled={pending}>
          {pending ? "Connecting..." : reconnect ? "Replace token" : "Connect Starling"}
        </Button>
      </form>
      <Feedback state={state} />
      <details className="text-sm">
        <summary className="w-fit cursor-pointer py-1 text-xs text-secondary hover:text-ink">Where to get a token</summary>
        <p className="mt-1 max-w-2xl text-muted">
          Create one in the Starling developer portal under Personal Access, with only these read permissions:{" "}
          {scopes.map((s, i) => (
            <span key={s}>
              <code className="font-mono text-xs wrap-anywhere">{s}</code>
              {i < scopes.length - 1 ? ", " : "."}
            </span>
          ))}{" "}
          The token is checked with Starling, then stored encrypted on this computer. It is never shown again.
        </p>
      </details>
    </div>
  );
}
