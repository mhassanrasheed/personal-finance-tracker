import { LogOut } from "lucide-react";
import { navRow, navRowIdle } from "@/components/layout";
import { signOut } from "../server/actions";

export function SignOutButton() {
  return (
    <form action={signOut}>
      <button type="submit" className={`${navRow} ${navRowIdle}`}>
        <LogOut className="size-4 shrink-0" aria-hidden />
        Sign out
      </button>
    </form>
  );
}
