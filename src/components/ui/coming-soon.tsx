import { EmptyState } from "./card";

/** Honest placeholder for screens that arrive in a later milestone. */
export function ComingSoon({ milestone, children }: { milestone: string; children: React.ReactNode }) {
  return (
    <EmptyState>
      <p className="font-medium text-ink">{children}</p>
      <p className="mt-1 text-xs text-muted">Planned for {milestone}</p>
    </EmptyState>
  );
}
