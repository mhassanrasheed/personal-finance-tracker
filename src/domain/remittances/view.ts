import type { PeriodTotal, Remittance } from "./remittance";

/** What the totals table can be split by, in the order offered. */
export const TOTALS_BY = { purpose: "Purpose", year: "Year", month: "Month" } as const;
export type TotalsBy = keyof typeof TOTALS_BY;

/** How many transfers the history lists until you ask for all of them. */
export const RECENT_TRANSFERS = 12;

export interface RemittanceView {
  /** The Insights tab rather than the list of transfers. */
  insights: boolean;
  /** The year whose months the home expenses section lists; null for the latest. */
  homeYear: string | null;
  by: TotalsBy;
  /** List every transfer, not just the latest ones. */
  all: boolean;
}

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export function parseRemittanceView(params: Record<string, string | string[] | undefined>): RemittanceView {
  const by = first(params.by);
  const home = first(params.home);
  return { insights: first(params.view) === "insights", homeYear: home && /^\d{4}$/.test(home) ? home : null, by: by && Object.hasOwn(TOTALS_BY, by) ? (by as TotalsBy) : "purpose", all: first(params.history) === "all" };
}

/** The page's address for a view, leaving out what is the default. */
export function remittanceHref(view: RemittanceView): string {
  const q = new URLSearchParams(
    view.insights ? { view: "insights", ...(view.homeYear && { home: view.homeYear }) } : { ...(view.by !== "purpose" && { by: view.by }), ...(view.all && { history: "all" }) },
  ).toString();
  return `/remittances${q ? `?${q}` : ""}`;
}

export interface HistoryYear {
  /** The whole year's totals, even when only some of its transfers are listed. */
  total: PeriodTotal;
  items: Remittance[];
}

/** Puts transfers (newest first) under their years, keeping the order; at most `limit` of them. */
export function groupHistory(rows: readonly Remittance[], byYear: readonly PeriodTotal[], limit = Infinity): HistoryYear[] {
  const shown = rows.slice(0, limit);
  return byYear.map((total) => ({ total, items: shown.filter((r) => r.sentOn.startsWith(total.key)) })).filter((y) => y.items.length > 0);
}
