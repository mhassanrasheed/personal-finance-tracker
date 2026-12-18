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
      <div className="w-full max-w-sm rounded-2xl border border-zinc-200 bg-white p-8 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
        <div className="mb-6 flex items-center gap-2 text-sm font-semibold">
          <Wallet className="size-5 text-brand-500" />
          Finance Tracker
        </div>
        <h1 className="text-xl font-semibold tracking-tight">{firstRun ? "Set up your passkey" : "Welcome back"}</h1>
        <p className="mt-1 mb-6 text-sm text-zinc-500 dark:text-zinc-400">
          {firstRun
            ? "Create a passkey with Touch ID, your phone or a security key. No password is ever stored."
            : "Sign in with the passkey you set up for this app."}
        </p>
        <PasskeyPanel mode={firstRun ? "register" : "login"} next={next} appOrigin={webAuthnConfigFromEnv().origin} />
      </div>
    </main>
  );
}
