import Link from "next/link";
import { formatMoney } from "./money";

/**
 * One line of a breakdown: what, its share of the whole, how much, and a bar for the share (0 to 1).
 * With `href` the line is a link; `current` marks the one being looked at. Children go under the bar.
 */
export function ShareRow({
  label,
  share,
  minor,
  href,
  current = false,
  showShare = true,
  children,
}: {
  label: React.ReactNode;
  share: number;
  minor: number;
  href?: string;
  current?: boolean;
  /** Off when the bar compares sizes rather than parts of a whole. */
  showShare?: boolean;
  children?: React.ReactNode;
}) {
  const percent = `${Math.min(1, Math.max(0, share)) * 100}%`;
  const content = (
    <>
      <span className="flex items-baseline gap-3">
        <span className={`min-w-0 flex-1 truncate ${current ? "font-medium" : ""}`}>{label}</span>
        {showShare && <span className="w-10 shrink-0 text-right text-xs text-muted tabular-nums">{Math.round(share * 100)}%</span>}
        <span className="min-w-20 shrink-0 text-right tabular-nums">{formatMoney(minor)}</span>
      </span>
      <span className="mt-1 block h-1 rounded-full bg-raised">
        {share > 0 && <span className={`block h-full min-w-1 rounded-full ${current ? "bg-accent" : "bg-bar"}`} style={{ width: percent }} />}
      </span>
      {children}
    </>
  );
  return href ? (
    <Link href={href} aria-current={current ? "true" : undefined} className="block rounded-lg py-1.5 transition-colors hover:text-accent">
      {content}
    </Link>
  ) : (
    <div className="py-1.5">{content}</div>
  );
}
