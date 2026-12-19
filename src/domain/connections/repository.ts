import type { Integration } from "../model/values";
import type { ConnectionSummary, OtherAccount } from "./model";

/** Port: bank connections. Implemented in src/data/connections. */
export interface ConnectionRepository {
  /** Live connections (not file imports), with their accounts and latest balances. */
  list(): Promise<ConnectionSummary[]>;
  /** Accounts filled from files, and hidden ones of any kind, by name. */
  listOtherAccounts(): Promise<OtherAccount[]>;
  /** The live connection for this institution, if one exists (including disconnected ones). */
  findByInstitution(institutionId: string, integration: Integration): Promise<{ id: string; secretRef: string | null } | null>;
  create(institutionId: string, integration: Integration, secretRef: string): Promise<string>;
  /** Points an existing connection at new credentials and makes it active again. */
  reconnect(connectionId: string, secretRef: string): Promise<void>;
  /** Forgets the credentials and stops syncing. Accounts and transactions are kept. */
  disconnect(connectionId: string): Promise<{ secretRef: string | null }>;
}
