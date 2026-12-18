import type { ConnectionStatus, Integration } from "../model/values";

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
