import type { TxKind } from "../model/values";

/** One transaction waiting for review, as the Review page needs it. */
export interface ReviewRow {
  id: string;
  merchantId: string | null;
  merchantName: string | null;
  localDate: string; // YYYY-MM-DD
  amountMinor: number;
  currency: string;
  description: string;
  account: string;
  kind: TxKind;
}

/**
 * Rows from the same shop are reviewed together, so one choice can settle many rows.
 * Rows with no merchant are their own group.
 */
export interface ReviewGroup {
  /** "m:<merchantId>" or "t:<transactionId>". Sent back by the form to say which group to settle. */
  key: string;
  name: string;
  count: number;
  /** Signed sum per currency, e.g. { GBP: -4520 }. */
  totals: Record<string, number>;
  firstDate: string;
  lastDate: string;
  accounts: string[];
  /** Most common kind in the group, used as the form's starting value. */
  kind: TxKind;
  /** Newest first, at most SAMPLE_SIZE. */
  samples: ReviewRow[];
}

export const SAMPLE_SIZE = 5;

export type GroupKey = { merchantId: string } | { transactionId: string };

export function groupKeyOf(row: Pick<ReviewRow, "id" | "merchantId">): string {
  return row.merchantId ? `m:${row.merchantId}` : `t:${row.id}`;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Parses a key from a form. Returns null for anything malformed. */
export function parseGroupKey(key: unknown): GroupKey | null {
  if (typeof key !== "string") return null;
  const [type, id] = [key.slice(0, 2), key.slice(2)];
  if (!UUID.test(id)) return null;
  if (type === "m:") return { merchantId: id };
  if (type === "t:") return { transactionId: id };
  return null;
}

/** Groups rows by shop. Biggest groups first (most rows settled per choice), then by most recent. */
export function groupForReview(rows: readonly ReviewRow[]): ReviewGroup[] {
  const byKey = new Map<string, ReviewRow[]>();
  for (const r of rows) {
    const k = groupKeyOf(r);
    const list = byKey.get(k);
    if (list) list.push(r);
    else byKey.set(k, [r]);
  }

  const groups: ReviewGroup[] = [];
  for (const [key, list] of byKey) {
    const sorted = [...list].sort((a, b) => b.localDate.localeCompare(a.localDate) || a.id.localeCompare(b.id));
    const totals: Record<string, number> = {};
    const kinds = new Map<TxKind, number>();
    for (const r of list) {
      totals[r.currency] = (totals[r.currency] ?? 0) + r.amountMinor;
      kinds.set(r.kind, (kinds.get(r.kind) ?? 0) + 1);
    }
    const kind = [...kinds].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]![0];
    const first = sorted[0]!;
    groups.push({
      key,
      name: first.merchantName ?? first.description,
      count: list.length,
      totals,
      firstDate: sorted[sorted.length - 1]!.localDate,
      lastDate: first.localDate,
      accounts: [...new Set(list.map((r) => r.account))].sort(),
      kind,
      samples: sorted.slice(0, SAMPLE_SIZE),
    });
  }
  return groups.sort((a, b) => b.count - a.count || b.lastDate.localeCompare(a.lastDate) || a.key.localeCompare(b.key));
}

/** A choice in the category picker. Children are labelled with their parent. */
export interface CategoryOption {
  id: string;
  slug: string;
  name: string;
  parentName: string | null;
}
