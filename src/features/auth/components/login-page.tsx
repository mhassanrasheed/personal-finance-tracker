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
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm rounded-xl border border-line bg-surface p-6 sm:p-8">
        <div className="mb-6 flex items-center gap-2 text-base font-medium">
          <Wallet className="size-4 text-accent" aria-hidden />
          Finance Tracker
        </div>
        <h1 className="text-xl font-medium">{firstRun ? "Set up your passkey" : "Welcome back"}</h1>
        <p className="mt-1 mb-6 text-sm text-muted">
          {firstRun
            ? "Create a passkey with Touch ID, your phone or a security key. No password is ever stored."
            : "Sign in with the passkey you set up for this app."}
        </p>
        <PasskeyPanel mode={firstRun ? "register" : "login"} next={next} appOrigin={webAuthnConfigFromEnv().origin} />
      </div>
    </main>
  );
}
