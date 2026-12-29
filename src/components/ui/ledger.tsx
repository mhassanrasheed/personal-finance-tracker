/** A stretch of a passbook-style list: a strip with the day or year and its total, then the rows. Sits inside one card. */
export function LedgerSection({
  id,
  title,
  note,
  totalLabel,
  total,
  children,
}: {
  id: string;
  title: string;
  /** Quiet words after the title, e.g. "3 of 8 on this page". */
  note?: string | false;
  /** Read out before the total, e.g. "Day total". */
  totalLabel: string;
  total: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="border-t border-line first:border-t-0">
      <div className="flex items-baseline justify-between gap-4 border-b border-line bg-raised px-4 py-2 text-xs sm:px-5">
        <h2 id={id} className="font-medium">
          {title}
          {note && <span className="font-normal text-muted"> · {note}</span>}
        </h2>
        <p className="shrink-0 text-secondary tabular-nums">
          <span className="sr-only">{totalLabel} </span>
          {total}
        </p>
      </div>
      <ul className="divide-y divide-line">{children}</ul>
    </section>
  );
}

/**
 * One row. On phones two lines: what and how much, then category and side note.
 * Wider, the same cells sit in four columns that line up down the page.
 */
export function LedgerRow({
  title,
  detail,
  amount,
  amountNote,
  category,
  side,
  phoneSide = side,
  shared,
}: {
  title: string;
  /** Under the title, on wide screens only. */
  detail: string;
  amount: React.ReactNode;
  /** Under the amount, on wide screens only. */
  amountNote?: string | null;
  category: React.ReactNode;
  side: string;
  /** What `side` says on a phone, where `detail` and `amountNote` are hidden. */
  phoneSide?: string;
  /** A note under the whole row, on every screen. */
  shared?: React.ReactNode;
}) {
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-1 px-4 py-3 text-sm sm:px-5 md:grid-cols-[minmax(0,1fr)_13rem_8rem_7rem]">
      <div className="min-w-0">
        <p className="truncate font-medium md:overflow-visible md:break-words md:whitespace-normal">{title}</p>
        <p className="mt-0.5 hidden text-xs text-muted md:block">{detail}</p>
      </div>
      <div className="text-right whitespace-nowrap md:order-last">
        {amount}
        {amountNote && <p className="hidden text-xs text-muted tabular-nums md:block">{amountNote}</p>}
      </div>
      {/* Open on a phone, a form in here takes the whole width. */}
      <div className="min-w-0 has-[[open]]:col-span-full md:has-[[open]]:col-span-1">{category}</div>
      <p className="col-start-2 max-w-36 truncate text-right text-xs text-muted md:col-start-auto md:max-w-none md:text-left md:text-sm">
        <span className="md:hidden">{phoneSide}</span>
        <span className="hidden md:inline">{side}</span>
      </p>
      {shared && <div className="col-span-full text-xs text-secondary md:order-last">{shared}</div>}
    </li>
  );
}

/** A ledger total: one rule above, two below. */
export function LedgerTotal({ label, value }: { label: string; value: string }) {
  return (
    <div className={`flex justify-between gap-3 py-2 ${ledgerTotalClass}`}>
      <dt>{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}

/** The total's rules, for a table row. */
export const ledgerTotalClass = "border-t border-b-3 border-double border-t-ink border-b-ink font-medium [border-top-style:solid]";
