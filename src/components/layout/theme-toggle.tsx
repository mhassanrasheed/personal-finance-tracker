"use client";

import { Moon, Sun } from "lucide-react";
import { navRow, navRowIdle } from "./nav-row";

export function ThemeToggle() {
  function toggle() {
    const dark = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", dark);
    localStorage.setItem("theme", dark ? "dark" : "light");
  }

  return (
    <button type="button" onClick={toggle} className={`${navRow} ${navRowIdle}`}>
      <Sun className="hidden size-4 shrink-0 dark:block" aria-hidden />
      <Moon className="size-4 shrink-0 dark:hidden" aria-hidden />
      <span className="dark:hidden">Dark mode</span>
      <span className="hidden dark:inline">Light mode</span>
    </button>
  );
}
