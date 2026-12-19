import type { ComponentProps } from "react";

/** The card look, for elements other than a section (a link, a list, <details>). Add padding yourself. */
export const cardClass = "rounded-xl border border-line bg-surface";

/** A bordered section of a page. */
export function Card({ className = "", ...props }: ComponentProps<"section">) {
  return <section className={`${cardClass} p-4 sm:p-5 ${className}`} {...props} />;
}

/** Shown where a list would be when there is nothing in it. */
export function EmptyState({ className = "", ...props }: ComponentProps<"div">) {
  return <div className={`rounded-xl border border-dashed border-line-strong p-8 text-center text-sm text-muted ${className}`} {...props} />;
}
