import type { ConnectionSummary, OtherAccount } from "./model";

export interface AccountsOverview {
  /** Banks: ones that need you first, then working ones, then disconnected ones; by name within each. */
  connections: ConnectionSummary[];
  /** Accounts kept up to date with CSV files only. */
  fromFiles: OtherAccount[];
  /** Left out of the Overview and of the account filter. */
  hidden: OtherAccount[];
}

const ORDER: Record<ConnectionSummary["status"], number> = { needs_reauth: 0, error: 0, active: 1, disabled: 2 };

/** Puts everything the Accounts page lists in the order it shows it. */
export function arrangeAccounts(connections: readonly ConnectionSummary[], others: readonly OtherAccount[]): AccountsOverview {
  return {
    connections: [...connections].sort((a, b) => ORDER[a.status] - ORDER[b.status] || a.institutionName.localeCompare(b.institutionName)),
    fromFiles: others.filter((a) => !a.isHidden),
    hidden: others.filter((a) => a.isHidden),
  };
}
