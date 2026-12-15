import type { Metadata } from "next";
import { Wallet } from "lucide-react";
import { Nav } from "@/components/nav";
import { ThemeScript } from "@/components/theme-script";
import { ThemeToggle } from "@/components/theme-toggle";
import "./globals.css";

export const metadata: Metadata = {
  title: "Finance Tracker",
  description: "Personal finance and daily spending tracker",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-GB" suppressHydrationWarning>
      <head>
        <ThemeScript />
      </head>
      <body className="min-h-screen bg-zinc-50 font-sans text-zinc-900 antialiased dark:bg-zinc-950 dark:text-zinc-100">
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
            <Nav />
            <span className="md:hidden">
              <ThemeToggle />
            </span>
          </aside>
          <main className="flex-1 px-4 py-8 md:px-10">{children}</main>
        </div>
      </body>
    </html>
  );
}
