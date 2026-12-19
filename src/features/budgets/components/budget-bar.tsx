import type { BudgetProgress } from "@/domain/budgets";

const FILL: Record<BudgetProgress["status"], string> = { under: "bg-accent", near: "bg-warning", over: "bg-negative" };

/**
 * How much of a limit is used. While the month is running, an upright mark shows where an even pace would be today.
 * Hidden from screen readers: the same is always written beside it.
 */
export function BudgetBar({ progress, elapsed, className = "h-2" }: { progress: BudgetProgress; elapsed: number | null; className?: string }) {
  const { share, status } = progress;
  return (
    <span className={`relative block rounded-full bg-raised ${className}`} aria-hidden>
      {share > 0 && <span className={`block h-full min-w-1 rounded-full ${FILL[status]}`} style={{ width: `${Math.min(share, 1) * 100}%` }} />}
      {elapsed !== null && elapsed < 1 && <PaceMark className="absolute -inset-y-1" style={{ left: `${elapsed * 100}%` }} />}
    </span>
  );
}

/** The upright mark, ringed in the card's colour so it shows on any fill. */
export function PaceMark({ className = "", style }: { className?: string; style?: React.CSSProperties }) {
  return <span className={`w-0.5 -translate-x-1/2 rounded-full bg-ink ring-2 ring-surface ${className}`} style={style} aria-hidden />;
}
