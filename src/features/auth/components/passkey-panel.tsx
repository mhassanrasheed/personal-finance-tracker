"use client";

import { browserSupportsWebAuthn, startAuthentication, startRegistration } from "@simplewebauthn/browser";
import { KeyRound } from "lucide-react";
import { useState, useTransition } from "react";
import { beginLogin, beginRegistration, finishLogin, finishRegistration } from "../server/actions";

function describe(error: unknown): string {
  if (error instanceof Error && error.name === "NotAllowedError") return "Cancelled, or no passkey for this app was found on this device.";
  if (error instanceof Error && error.name === "InvalidStateError") return "This device already has a passkey for this app.";
  return "Something went wrong. Please try again.";
}

export function PasskeyPanel({ mode, next }: { mode: "register" | "login"; next?: string }) {
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("This device");
  const [pending, startTransition] = useTransition();

  function run() {
    setError(null);
    startTransition(async () => {
      if (!browserSupportsWebAuthn()) {
        setError("This browser does not support passkeys.");
        return;
      }
      try {
        if (mode === "register") {
          const begun = await beginRegistration();
          if (!begun.ok) return setError(begun.error);
          const response = await startRegistration({ optionsJSON: begun.options });
          const result = await finishRegistration(response, name, next);
          if (result?.error) setError(result.error);
        } else {
          const begun = await beginLogin();
          if (!begun.ok) return setError(begun.error);
          const response = await startAuthentication({ optionsJSON: begun.options });
          const result = await finishLogin(response, next);
          if (result?.error) setError(result.error);
        }
      } catch (e) {
        setError(describe(e));
      }
    });
  }

  return (
    <div className="space-y-4">
      {mode === "register" && (
        <label className="block text-sm">
          <span className="text-zinc-600 dark:text-zinc-400">Name this passkey</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={60}
            className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
          />
        </label>
      )}
      <button
        type="button"
        onClick={run}
        disabled={pending}
        className="flex w-full items-center justify-center gap-2 rounded-lg bg-brand-500 px-4 py-2.5 text-sm font-medium text-white hover:bg-brand-600 disabled:opacity-60"
      >
        <KeyRound className="size-4" />
        {pending ? "Waiting for your passkey..." : mode === "register" ? "Create passkey" : "Sign in with passkey"}
      </button>
      {error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}
