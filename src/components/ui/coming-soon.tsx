/** Honest placeholder for screens that arrive in a later milestone. */
export function ComingSoon({ milestone, children }: { milestone: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-zinc-300 p-10 text-center dark:border-zinc-700">
      <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">{children}</p>
      <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-500">Planned for {milestone}</p>
    </div>
  );
}
