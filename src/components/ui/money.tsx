const formatters = new Map<string, Intl.NumberFormat>();

function formatter(currency: string) {
  let f = formatters.get(currency);
  if (!f) {
    f = new Intl.NumberFormat("en-GB", { style: "currency", currency });
    formatters.set(currency, f);
  }
  return f;
}

/** Formats pence as e.g. "£1,234.56" or "-£3.20". */
export function formatMoney(minor: number, currency = "GBP"): string {
  return formatter(currency).format(minor / 100);
}

/** Amount with colour: money in is green, money out is neutral. */
export function Money({ minor, currency = "GBP", className = "" }: { minor: number; currency?: string; className?: string }) {
  const tone = minor > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-zinc-900 dark:text-zinc-100";
  return <span className={`tabular-nums ${tone} ${className}`}>{(minor > 0 ? "+" : "") + formatMoney(minor, currency)}</span>;
}
