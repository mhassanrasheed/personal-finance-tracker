"use client";

import { Menu, X } from "lucide-react";
import { useRef, useState } from "react";

const PANEL_ID = "mobile-menu";

/** The top bar on phones: the app's name and a button that opens the menu below it. */
export function MobileMenu({ brand, children }: { brand: React.ReactNode; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const Icon = open ? X : Menu;

  return (
    <header
      className="sticky top-0 z-20 border-b border-line bg-page md:hidden"
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !open) return;
        setOpen(false);
        button.current?.focus();
      }}
    >
      <div className="flex h-14 items-center justify-between pr-2 pl-4">
        {brand}
        <button
          ref={button}
          type="button"
          aria-expanded={open}
          aria-controls={PANEL_ID}
          onClick={() => setOpen(!open)}
          className="flex h-10 items-center gap-2 rounded-lg px-3 text-sm font-medium text-secondary hover:bg-raised hover:text-ink"
        >
          <Icon className="size-4" aria-hidden />
          Menu
        </button>
      </div>
      <div
        id={PANEL_ID}
        hidden={!open}
        // Following a link keeps this bar mounted, so close the menu here.
        onClick={(e) => {
          if ((e.target as Element).closest("a")) setOpen(false);
        }}
        className="absolute inset-x-0 top-full max-h-[calc(100dvh-3.5rem)] space-y-3 overflow-y-auto border-b border-line bg-page px-3 pt-1 pb-4 shadow-lg shadow-black/5"
      >
        {children}
      </div>
    </header>
  );
}
