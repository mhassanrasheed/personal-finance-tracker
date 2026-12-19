import type { LucideIcon } from "lucide-react";

export type ControlSize = "md" | "sm";

const SIZES: Record<ControlSize, string> = {
  md: "h-10 pl-3 text-sm md:h-9",
  sm: "h-8 pl-2 text-xs",
};

/** Room on the right: for an icon with the same space on both sides of it, or just the edge. */
const END: Record<ControlSize, { icon: string; plain: string }> = {
  md: { icon: "pr-10", plain: "pr-3" },
  sm: { icon: "pr-8", plain: "pr-2" },
};

/** The look shared by every form control. */
export const controlClass = (size: ControlSize, withIcon = false) =>
  `max-w-full rounded-lg border border-line-strong bg-surface text-ink ${SIZES[size]} ${END[size][withIcon ? "icon" : "plain"]}`;

/** Draws an icon at the right edge of a control. Clicks go through it to the control underneath. */
export function WithIcon({ icon: Icon, size, className = "", children }: { icon: LucideIcon; size: ControlSize; className?: string; children: React.ReactNode }) {
  return (
    <span className={`relative inline-flex max-w-full ${className}`}>
      {children}
      <Icon className={`pointer-events-none absolute top-1/2 size-4 -translate-y-1/2 text-secondary ${size === "md" ? "right-3" : "right-2"}`} aria-hidden />
    </span>
  );
}
