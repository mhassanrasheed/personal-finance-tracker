import { Wallet } from "lucide-react";
import { redirect } from "next/navigation";
import { safeReturnPath } from "@/domain/auth";
import { webAuthnConfigFromEnv } from "@/data";
import { authContext } from "../server/context";
import { isSignedIn } from "../server/session";
import { PasskeyPanel } from "./passkey-panel";

export async function LoginPage({ next }: { next?: string }) {
  if (await isSignedIn()) redirect(safeReturnPath(next));
  const firstRun = (await authContext().passkeys.count()) === 0;

  return (
    <main className="flex min-h-dvh items-center justify-center px-6 py-12">
      <div className="w-full max-w-xs">
        <p className="mb-10 flex items-center gap-2 text-base font-medium">
          <Wallet className="size-4 text-accent" aria-hidden />
          Finance Tracker
        </p>
        <h1 className="text-[1.75rem] leading-9 font-medium">{firstRun ? "Set up your passkey" : "Sign in"}</h1>
        <p className="mt-1 mb-6 text-sm text-muted">
          {firstRun
            ? "Use Touch ID, your phone or a security key. There is no password."
            : "Use the passkey you set up for this app."}
        </p>
        <PasskeyPanel mode={firstRun ? "register" : "login"} next={next} appOrigin={webAuthnConfigFromEnv().origin} />
      </div>
    </main>
  );
}
