import type { ConnectionStatus, Integration } from "../model/values";

/** An account the Accounts page lists apart from the live connections: filled from CSV files, or hidden. */
export interface OtherAccount {
  id: string;
  displayName: string;
  institutionName: string;
  isHidden: boolean;
  transactions: number;
  /** The days its transactions cover, "YYYY-MM-DD"; null when it has none. */
  firstDay: string | null;
  lastDay: string | null;
  /** The UK day a file was last imported for it, "YYYY-MM-DD"; null when none was. */
  lastImportedOn: string | null;
}

/** One row of the Accounts page: a bank connection and how its syncing is going. */
export interface ConnectionSummary {
  id: string;
  institutionId: string;
  institutionName: string;
  integration: Integration;
  status: ConnectionStatus;
  lastSuccessAt: Date | null;
  lastAttemptAt: Date | null;
  lastError: string | null;
  consecutiveFailures: number;
  accounts: { id: string; displayName: string; type: string; balanceMinor: number | null; currency: string; isLiability: boolean }[];
}
