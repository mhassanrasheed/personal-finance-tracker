import type { Metadata } from "next";
import { ThemeScript } from "@/components/layout";
import { plexMono, plexSans } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Finance Tracker", template: "%s · Finance Tracker" },
  description: "Personal finance and daily spending tracker",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-GB" className={`${plexSans.variable} ${plexMono.variable}`} suppressHydrationWarning>
      {/* Browser extensions such as Grammarly add attributes to <body> before React loads; this only
          ignores attribute differences on <body> itself, never on what is inside it. */}
      <body className="min-h-screen bg-page font-sans text-ink antialiased" suppressHydrationWarning>
        <ThemeScript />
        {children}
      </body>
    </html>
  );
}
