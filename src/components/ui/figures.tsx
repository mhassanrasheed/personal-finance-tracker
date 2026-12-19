import { formatMoney } from "./money";

/** The one big number a page leads with. Children say what it compares to. */
export function LeadFigure({ label, minor, currency, children }: { label: string; minor: number; currency?: string; children?: React.ReactNode }) {
  return (
    <div>
      <p className="text-sm text-secondary">{label}</p>
      <p className="mt-1 text-5xl leading-none font-medium tracking-tight">{formatMoney(minor, currency)}</p>
      {children}
    </div>
  );
}

/** Holds the smaller figures beside the lead one: under it, behind a rule, on a phone. */
export function SideFigures({ children }: { children: React.ReactNode }) {
  return <dl className="grid w-full grid-cols-2 gap-x-8 gap-y-4 border-t border-line pt-4 sm:w-auto sm:border-t-0 sm:pt-0">{children}</dl>;
}

export function SideFigure({ label, value, children }: { label: string; value: string; children?: React.ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-muted">{label}</dt>
      <dd>
        <span className="mt-1 block text-xl font-medium">{value}</span>
        {children}
      </dd>
    </div>
  );
}
