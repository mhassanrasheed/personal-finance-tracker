import { toLocalDate } from "../sync/normalise";
import type { ConnectionSummary, OtherAccount } from "./model";

const HOUR_MS = 60 * 60 * 1000;
/** Banks sync every 4 to 6 hours. A day of failures is several tries in a row, not a passing hiccup. */
export const FAILING_AFTER_MS = 24 * HOUR_MS;
/** With no failures, nothing has tried: the laptop was asleep or the app closed. A weekend of that is normal. */
export const LATE_AFTER_MS = 72 * HOUR_MS;
/** How many days a file account may lag the days being looked at: card payments take a few days to reach a statement. */
export const FILE_LAG_DAYS = 7;

export interface DataGap {
  /** The connection's id, or the account's for a file account. */
  id: string;
  /** The bank, or the account when two from one bank are listed. */
  name: string;
  reason: "reconnect" | "failing" | "late" | "file";
  /** The last day we have data for: the last sync, or a file account's last payment. "YYYY-MM-DD". */
  dataTo: string;
  /** File accounts: the day of the last import, when later than the last payment. */
  lastImportedOn: string | null;
  /** Days being looked at are missing from the totals. */
  incomplete: boolean;
}

const daysBefore = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) - n * 24 * HOUR_MS).toISOString().slice(0, 10);

function connectionProblem(c: ConnectionSummary, now: Date): "reconnect" | "failing" | "late" | null {
  if (c.status === "disabled" || !c.lastSuccessAt || c.accounts.length === 0) return null;
  if (c.status === "needs_reauth") return "reconnect";
  const age = now.getTime() - c.lastSuccessAt.getTime();
  if (c.status === "error" || (c.consecutiveFailures > 0 && age > FAILING_AFTER_MS)) return "failing";
  return age > LATE_AFTER_MS ? "late" : null;
}

/**
 * Banks whose data has stopped coming in, and file accounts not imported lately, when looking at days up to
 * `through`. Empty when all is well. A file doesn't say which days it covers, so the day it was imported counts
 * as covered: a card you rarely use stays quiet as long as you keep importing it.
 */
export function dataGaps({ connections, files, through, now }: { connections: readonly ConnectionSummary[]; files: readonly OtherAccount[]; through: string; now: Date }): DataGap[] {
  const live = connections.flatMap((c) => {
    const reason = connectionProblem(c, now);
    if (!reason) return [];
    const dataTo = toLocalDate(c.lastSuccessAt!);
    return [{ id: c.id, name: c.institutionName, account: c.institutionName, reason, dataTo, lastImportedOn: null, incomplete: dataTo < through }];
  });
  const fromFiles = files.flatMap((a) => {
    if (a.isHidden || !a.lastDay) return [];
    const lastImportedOn = a.lastImportedOn && a.lastImportedOn > a.lastDay ? a.lastImportedOn : null;
    if ((lastImportedOn ?? a.lastDay) >= daysBefore(through, FILE_LAG_DAYS)) return [];
    return [{ id: a.id, name: a.institutionName, account: a.displayName, reason: "file" as const, dataTo: a.lastDay, lastImportedOn, incomplete: true }];
  });
  const all = [...live, ...fromFiles];
  return all.map(({ account, ...g }) => ({ ...g, name: all.filter((o) => o.name === g.name).length > 1 ? account : g.name }));
}
