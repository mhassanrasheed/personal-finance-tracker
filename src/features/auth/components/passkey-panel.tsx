"use client";

import { browserSupportsWebAuthn, startAuthentication, startRegistration } from "@simplewebauthn/browser";
import { KeyRound } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import { Button, Field, Input, Notice } from "@/components/ui";
import { canonicalOriginRedirect } from "@/domain/auth";
import { beginLogin, beginRegistration, finishLogin, finishRegistration } from "../server/actions";

function describe(error: unknown, appOrigin: string): string {
  if (error instanceof Error && error.name === "SecurityError") return `Passkeys only work at ${appOrigin}. Open the app there.`;
  if (error instanceof Error && error.name === "NotAllowedError") return "Cancelled, or no passkey for this app was found on this device.";
  if (error instanceof Error && error.name === "InvalidStateError") return "This device already has a passkey for this app.";
  return "Something went wrong. Please try again.";
}

export function PasskeyPanel({ mode, next, appOrigin }: { mode: "register" | "login"; next?: string; appOrigin: string }) {
  const [error, setError] = useState<string | null>(null);

  // Passkeys are tied to one hostname (APP_ORIGIN). If the page was opened another way,
  // for example http://127.0.0.1:3000 instead of http://localhost:3000, move to the right address.
  useEffect(() => {
    const target = canonicalOriginRedirect(window.location.href, appOrigin);
    if (target) window.location.replace(target);
  }, [appOrigin]);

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
        setError(describe(e, appOrigin));
      }
    });
  }

  return (
    <div className="space-y-4">
      {mode === "register" && (
        <Field label="Name this passkey">
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
        </Field>
      )}
      <Button
        onClick={run}
        disabled={pending}
        className="w-full"
      >
        <KeyRound className="size-4" />
        {pending ? "Waiting for your passkey..." : mode === "register" ? "Create passkey" : "Sign in with passkey"}
      </Button>
      {error && (
        <Notice tone="error" plain>
          {error}
        </Notice>
      )}
    </div>
  );
}
