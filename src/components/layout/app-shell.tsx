import { Wallet } from "lucide-react";
import { MobileMenu } from "./mobile-menu";
import { SidebarNav } from "./sidebar-nav";
import { ThemeToggle } from "./theme-toggle";

function Brand() {
  return (
    <span className="flex items-center gap-2 text-base font-medium">
      <Wallet className="size-4 shrink-0 text-accent" aria-hidden />
      Finance Tracker
    </span>
  );
}

/** Page frame shared by every screen: a sidebar (a top bar with a menu on phones) plus the content area. */
export function AppShell({ children, footer }: { children: React.ReactNode; footer?: React.ReactNode }) {
  const controls = (
    <div className="space-y-0.5 border-t border-line pt-3">
      <ThemeToggle />
      {footer}
    </div>
  );
  return (
    <div className="min-h-screen md:flex">
      <MobileMenu brand={<Brand />}>
        <SidebarNav />
        {controls}
      </MobileMenu>

      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col gap-6 overflow-y-auto border-r border-line px-3 py-5 md:flex">
        <div className="px-3">
          <Brand />
        </div>
        <SidebarNav />
        <div className="mt-auto">{controls}</div>
      </aside>

      <main className="min-w-0 flex-1 px-4 py-6 md:px-8 md:py-8">
        <div className="mx-auto max-w-6xl">{children}</div>
      </main>
    </div>
  );
}
