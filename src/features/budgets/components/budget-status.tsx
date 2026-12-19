import { CircleAlert, CircleCheck, TriangleAlert } from "lucide-react";
import { formatMoney } from "@/components/ui";
import { type BudgetProgress, type BudgetStatus as Status, NEAR_SHARE } from "@/domain/budgets";
import { percentUsed } from "./labels";

const LOOK = {
  under: { icon: CircleCheck, tone: "text-positive" },
  near: { icon: TriangleAlert, tone: "text-warning" },
  over: { icon: CircleAlert, tone: "text-negative" },
};

function label({ status, share, remainingMinor }: BudgetProgress, running: boolean): string {
  if (status === "over") return `Over by ${formatMoney(-remainingMinor)}`;
  if (remainingMinor === 0) return "Limit reached";
  if (status === "near") return share >= NEAR_SHARE ? "Close to the limit" : "Ahead of pace";
  return running ? "On track" : "Within the limit";
}

/** A status's icon and colour beside its words. */
export function StatusLabel({ status, children }: { status: Status; children: React.ReactNode }) {
  const { icon: Icon, tone } = LOOK[status];
  return (
    <span className={`inline-flex items-center gap-1.5 font-medium tabular-nums ${tone}`}>
      <Icon className="size-4 shrink-0" aria-hidden />
      {children}
    </span>
  );
}

/** For a list that already shows the spending: "Over by £10.50 · £120.00 limit". */
export function CompactBudgetStatus({ progress, running }: { progress: BudgetProgress; running: boolean }) {
  return (
    <span className="flex flex-wrap items-center gap-x-1.5 text-xs">
      <StatusLabel status={progress.status}>{label(progress, running)}</StatusLabel>
      <span className="text-muted tabular-nums">· {formatMoney(progress.limitMinor)} limit</span>
    </span>
  );
}

/** Where a budget stands, in an icon and words: "Close to the limit · £12.00 left · 94% used". */
export function BudgetStatus({ progress, running }: { progress: BudgetProgress; running: boolean }) {
  const { icon: Icon, tone } = LOOK[progress.status];
  const { remainingMinor, aheadMinor, share, status } = progress;
  const facts = [
    ...(remainingMinor > 0 ? [`${formatMoney(remainingMinor)} left`] : []),
    `${percentUsed(share)} used`,
    ...(status === "near" && share < NEAR_SHARE ? [`${formatMoney(aheadMinor)} more than an even pace`] : []),
  ];
  return (
    <p className="flex items-start gap-1.5 text-xs text-muted">
      <Icon className={`size-4 shrink-0 ${tone}`} aria-hidden />
      <span className="tabular-nums">
        <span className={`font-medium ${tone}`}>{label(progress, running)}</span>
        {facts.map((f) => ` · ${f}`)}
      </span>
    </p>
  );
}
