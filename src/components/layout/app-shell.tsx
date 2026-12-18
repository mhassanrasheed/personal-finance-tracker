import { Wallet } from "lucide-react";
import { SidebarNav } from "./sidebar-nav";
import { ThemeToggle } from "./theme-toggle";

/** Page frame shared by every screen: sidebar (top bar on mobile) plus content area. */
export function AppShell({ children, footer }: { children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <div className="mx-auto flex min-h-screen max-w-7xl flex-col md:flex-row">
      <aside className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 md:w-60 md:flex-col md:items-stretch md:justify-start md:gap-8 md:border-r md:border-b-0 md:px-4 md:py-6 dark:border-zinc-800">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-2 px-2 text-sm font-semibold">
            <Wallet className="size-5 text-brand-500" />
            <span className="hidden sm:inline">Finance Tracker</span>
          </span>
          <span className="hidden md:block">
            <ThemeToggle />
          </span>
        </div>
        <SidebarNav />
        {footer && <div className="md:mt-auto">{footer}</div>}
        <span className="md:hidden">
          <ThemeToggle />
        </span>
      </aside>
      <main className="flex-1 px-4 py-8 md:px-10">{children}</main>
    </div>
  );
}
