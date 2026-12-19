import Link from "next/link";

/** A row of links where one is chosen, e.g. day, week or month. */
export function SwitchLinks({ label, options, scroll }: { label: string; options: { href: string; label: string; current: boolean }[]; scroll?: boolean }) {
  return (
    <nav aria-label={label} className="inline-flex gap-0.5 rounded-lg border border-line bg-surface p-0.5 text-sm">
      {options.map((o) => (
        <Link
          key={o.href}
          href={o.href}
          scroll={scroll}
          aria-current={o.current ? "page" : undefined}
          className={`flex h-9 items-center rounded-md px-4 transition-colors md:h-8 ${o.current ? "bg-raised font-medium text-ink" : "text-secondary hover:text-ink"}`}
        >
          {o.label}
        </Link>
      ))}
    </nav>
  );
}
