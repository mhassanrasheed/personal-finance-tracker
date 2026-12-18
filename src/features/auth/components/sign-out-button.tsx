import { LogOut } from "lucide-react";
import { signOut } from "../server/actions";

export function SignOutButton() {
  return (
    <form action={signOut}>
      <button
        type="submit"
        className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/60 dark:hover:text-zinc-100"
      >
        <LogOut className="size-4 shrink-0" />
        <span className="hidden sm:inline">Sign out</span>
      </button>
    </form>
  );
}
