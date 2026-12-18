import { drizzle } from "drizzle-orm/node-postgres";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { Pool } from "pg";
import * as schema from "./schema";

/**
 * Any Drizzle Postgres database using our schema. The app uses node-postgres;
 * tests pass an in-memory PGlite database with the same type.
 */
export type Database = PgDatabase<PgQueryResultHKT, typeof schema>;

export function createDatabase(url: string) {
  const pool = new Pool({ connectionString: url, max: 10 });
  return { db: drizzle(pool, { schema }) as Database, close: () => pool.end() };
}

let shared: ReturnType<typeof createDatabase> | undefined;

/** One pooled connection per server process, created on first use. */
export function getDb(): Database {
  if (!shared) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set. Copy .env.example to .env and fill it in.");
    shared = createDatabase(url);
  }
  return shared.db;
}
