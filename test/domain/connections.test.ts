import { describe, expect, it } from "vitest";
import {
  arrangeAccounts,
  checkAccess,
  ConnectionRejectedError,
  type ConnectionSummary,
  connectWithCredentials,
  disconnect,
  type OtherAccount,
  storeConnection,
} from "../../src/domain/connections";
import type { ConnectionRepository } from "../../src/domain/connections";
import type { CredentialStore } from "../../src/domain/ports/credential-store";
import { type ProviderAdapter, type ProviderCredentials, ReauthRequiredError } from "../../src/domain/ports/provider-adapter";

class MemoryCredentials implements CredentialStore {
  saved = new Map<string, ProviderCredentials>();
  private n = 0;
  async save(c: ProviderCredentials) {
    const ref = `ref-${++this.n}`;
    this.saved.set(ref, c);
    return ref;
  }
  async read(ref: string) {
    return this.saved.get(ref) ?? null;
  }
  async replace(ref: string, c: ProviderCredentials) {
    this.saved.set(ref, c);
  }
  async remove(ref: string) {
    this.saved.delete(ref);
  }
}

class MemoryConnections implements ConnectionRepository {
  rows: { id: string; institutionId: string; integration: string; secretRef: string | null; status: string }[] = [];
  async list() {
    return [];
  }
  async listOtherAccounts() {
    return [];
  }
  async findByInstitution(institutionId: string, integration: string) {
    return this.rows.find((r) => r.institutionId === institutionId && r.integration === integration) ?? null;
  }
  async create(institutionId: string, integration: string, secretRef: string) {
    const id = `conn-${this.rows.length + 1}`;
    this.rows.push({ id, institutionId, integration, secretRef, status: "active" });
    return id;
  }
  async reconnect(id: string, secretRef: string) {
    Object.assign(this.rows.find((r) => r.id === id)!, { secretRef, status: "active" });
  }
  async disconnect(id: string) {
    const row = this.rows.find((r) => r.id === id)!;
    const secretRef = row.secretRef;
    Object.assign(row, { secretRef: null, status: "disabled" });
    return { secretRef };
  }
}

function adapter(result: "ok" | "empty" | "reauth"): ProviderAdapter {
  return {
    integration: "starling_pat",
    async listAccounts() {
      if (result === "reauth") throw new ReauthRequiredError("nope");
      return result === "empty" ? [] : [{ externalId: "a", type: "current", currency: "GBP", displayName: "A", isLiability: false }];
    },
    async fetchBalances() {
      return [];
    },
    async fetchTransactions() {
      return { transactions: [], completeFrom: null };
    },
    async consentStatus() {
      return { status: "active" };
    },
  } as ProviderAdapter;
}

describe("connectWithCredentials", () => {
  it("stores a working token and creates one connection", async () => {
    const repo = new MemoryConnections();
    const credentials = new MemoryCredentials();
    const id = await connectWithCredentials({ repo, credentials, adapter: adapter("ok") }, "starling", { accessToken: "fake-1" });
    expect(repo.rows).toEqual([expect.objectContaining({ id, institutionId: "starling", status: "active" })]);
    expect([...credentials.saved.values()]).toEqual([{ accessToken: "fake-1" }]);
  });

  it("never stores a token the bank rejects or that sees no accounts", async () => {
    for (const r of ["reauth", "empty"] as const) {
      const repo = new MemoryConnections();
      const credentials = new MemoryCredentials();
      await expect(connectWithCredentials({ repo, credentials, adapter: adapter(r) }, "starling", { accessToken: "bad" })).rejects.toBeInstanceOf(
        ConnectionRejectedError,
      );
      expect(repo.rows).toHaveLength(0);
      expect(credentials.saved.size).toBe(0);
    }
  });

  it("reconnecting replaces the token on the same connection and deletes the old one", async () => {
    const repo = new MemoryConnections();
    const credentials = new MemoryCredentials();
    const deps = { repo, credentials, adapter: adapter("ok") };
    const first = await connectWithCredentials(deps, "starling", { accessToken: "fake-1" });
    await disconnect(deps, first);
    expect(credentials.saved.size).toBe(0);
    const again = await connectWithCredentials(deps, "starling", { accessToken: "fake-2" });
    const third = await connectWithCredentials(deps, "starling", { accessToken: "fake-3" });
    expect(again).toBe(first);
    expect(third).toBe(first);
    expect(repo.rows).toHaveLength(1);
    expect([...credentials.saved.values()]).toEqual([{ accessToken: "fake-3" }]);
  });
});

describe("storeConnection and checkAccess (OAuth banks)", () => {
  it("stores without checking, and reports waiting until the bank accepts the token", async () => {
    const repo = new MemoryConnections();
    const credentials = new MemoryCredentials();
    const id = await storeConnection({ repo, credentials }, "monzo", "monzo_api", { accessToken: "fake" });
    const ref = repo.rows.find((r) => r.id === id)!.secretRef!;
    expect(await checkAccess({ credentials, adapter: adapter("reauth") }, ref)).toBe("waiting");
    expect(await checkAccess({ credentials, adapter: adapter("ok") }, ref)).toBe("ready");
    expect(await checkAccess({ credentials, adapter: adapter("ok") }, "missing")).toBe("waiting");
  });

  it("signing in again keeps one connection and drops the old token", async () => {
    const repo = new MemoryConnections();
    const credentials = new MemoryCredentials();
    const a = await storeConnection({ repo, credentials }, "monzo", "monzo_api", { accessToken: "fake-1" });
    const b = await storeConnection({ repo, credentials }, "monzo", "monzo_api", { accessToken: "fake-2" });
    expect(b).toBe(a);
    expect([...credentials.saved.values()]).toEqual([{ accessToken: "fake-2" }]);
  });
});

describe("arrangeAccounts", () => {
  const bank = (institutionName: string, status: ConnectionSummary["status"]): ConnectionSummary => ({
    id: institutionName,
    institutionId: institutionName,
    institutionName,
    integration: "starling_pat",
    status,
    lastSuccessAt: null,
    lastAttemptAt: null,
    lastError: null,
    consecutiveFailures: 0,
    accounts: [],
  });
  const other = (id: string, isHidden: boolean): OtherAccount => ({ id, displayName: id, institutionName: "Bank", isHidden, transactions: 0, firstDay: null, lastDay: null, lastImportedOn: null });

  it("puts banks that need you first and disconnected ones last, and splits files from hidden", () => {
    const o = arrangeAccounts([bank("A", "disabled"), bank("C", "active"), bank("B", "active"), bank("D", "needs_reauth")], [other("file", false), other("gone", true)]);
    expect(o.connections.map((c) => c.id)).toEqual(["D", "B", "C", "A"]);
    expect(o.fromFiles.map((a) => a.id)).toEqual(["file"]);
    expect(o.hidden.map((a) => a.id)).toEqual(["gone"]);
  });
});
