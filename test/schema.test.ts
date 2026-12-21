import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const MIGRATIONS = join(import.meta.dirname, "..", "drizzle");

async function migratedDb() {
  const db = new PGlite();
  for (const file of readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort()) {
    const sql = readFileSync(join(MIGRATIONS, file), "utf8");
    for (const stmt of sql.split("--> statement-breakpoint")) {
      if (stmt.trim()) await db.exec(stmt);
    }
  }
  return db;
}

describe("schema migration", () => {
  let db: PGlite;
  let accountId: string;

  beforeAll(async () => {
    db = await migratedDb();
    await db.exec(`
      insert into institutions (id, name, kind, integration) values ('monzo', 'Monzo', 'bank', 'monzo_api');
    `);
    const conn = await db.query<{ id: string }>(
      `insert into connections (institution_id, integration) values ('monzo', 'monzo_api') returning id`,
    );
    const acc = await db.query<{ id: string }>(
      `insert into accounts (connection_id, external_id, type, display_name) values ($1, 'acc_1', 'current', 'Monzo') returning id`,
      [conn.rows[0]!.id],
    );
    accountId = acc.rows[0]!.id;
  });

  const insertTx = (externalId: string, amount: number) =>
    db.query(
      `insert into transactions (account_id, external_id, status, occurred_at, local_date, amount_minor, currency,
         description_raw, description, fingerprint)
       values ($1, $2, 'booked', now(), current_date, $3, 'GBP', 'TESCO', 'Tesco', 'fp')`,
      [accountId, externalId, amount],
    );

  it("applies cleanly", async () => {
    const res = await db.query<{ n: number }>(
      `select count(*)::int as n from information_schema.tables where table_schema = 'public'`,
    );
    expect(res.rows[0]!.n).toBe(29);
  });

  it("rejects a duplicate provider transaction (idempotent sync key)", async () => {
    await insertTx("tx_1", -1850);
    await expect(insertTx("tx_1", -1850)).rejects.toThrow(/duplicate key/);
  });

  it("supports upsert on (account_id, external_id)", async () => {
    await db.query(
      `insert into transactions (account_id, external_id, status, occurred_at, local_date, amount_minor, currency,
         description_raw, description, fingerprint)
       values ($1, 'tx_1', 'booked', now(), current_date, -1900, 'GBP', 'TESCO', 'Tesco', 'fp')
       on conflict (account_id, external_id) do update set amount_minor = excluded.amount_minor`,
      [accountId],
    );
    const res = await db.query<{ amount_minor: number }>(
      `select amount_minor from transactions where external_id = 'tx_1'`,
    );
    expect(res.rows).toHaveLength(1);
    expect(Number(res.rows[0]!.amount_minor)).toBe(-1900);
  });

  it("rejects zero-amount transactions", async () => {
    await expect(insertTx("tx_zero", 0)).rejects.toThrow(/transactions_amount_nonzero/);
  });
});
