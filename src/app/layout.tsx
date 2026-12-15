import type { Metadata } from "next";
import { AppShell, ThemeScript } from "@/components/layout";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Finance Tracker", template: "%s · Finance Tracker" },
  description: "Personal finance and daily spending tracker",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-GB" suppressHydrationWarning>
      <head>
        <ThemeScript />
      </head>
      <body className="min-h-screen bg-zinc-50 font-sans text-zinc-900 antialiased dark:bg-zinc-950 dark:text-zinc-100">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
