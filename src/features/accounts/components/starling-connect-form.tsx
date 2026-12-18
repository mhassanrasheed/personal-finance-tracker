"use client";

import { CheckCircle2, KeyRound, TriangleAlert } from "lucide-react";
import { useActionState } from "react";
import { type ConnectState, connectStarling } from "../server/actions";

export function StarlingConnectForm({ scopes, reconnect }: { scopes: readonly string[]; reconnect: boolean }) {
  const [state, action, pending] = useActionState<ConnectState, FormData>(connectStarling, null);

  return (
    <div className="space-y-3">
      <form action={action} className="flex flex-wrap items-center gap-3">
        <input
          type="password"
          name="token"
          required
          autoComplete="off"
          spellCheck={false}
          placeholder="Personal access token"
          aria-label="Starling personal access token"
          className="min-w-64 flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-sm dark:border-zinc-700 dark:bg-zinc-900"
        />
        <button
          type="submit"
          disabled={pending}
          className="inline-flex items-center gap-2 rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white hover:bg-brand-600 disabled:opacity-60"
        >
          <KeyRound className="size-4" />
          {pending ? "Connecting..." : reconnect ? "Replace token" : "Connect Starling"}
        </button>
      </form>
      <p className="text-xs text-zinc-500">
        Create a token in the Starling developer portal under Personal Access, with only these read permissions:{" "}
        {scopes.map((s, i) => (
          <span key={s}>
            <code>{s}</code>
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
    <p role="status" className="flex items-start gap-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300">
      <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
      {state.message}
    </p>
  ) : (
    <p role="alert" className="flex items-start gap-2 rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-400">
      <TriangleAlert className="mt-0.5 size-4 shrink-0" />
      {state.error}
    </p>
  );
}
