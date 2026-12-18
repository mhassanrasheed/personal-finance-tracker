import { count, eq, sql } from "drizzle-orm";
import type { NewPasskey, Passkey, PasskeyRepository } from "@/domain/auth";
import type { Database } from "../db/client";
import { passkeys } from "../db/schema";

type Row = typeof passkeys.$inferSelect;

const toPasskey = (r: Row): Passkey => ({
  id: r.id,
  publicKey: new Uint8Array(r.publicKey),
  counter: r.counter,
  transports: r.transports,
  deviceType: r.deviceType === "multiDevice" ? "multiDevice" : "singleDevice",
  backedUp: r.backedUp,
  name: r.name,
  createdAt: r.createdAt,
  lastUsedAt: r.lastUsedAt,
});

export class DrizzlePasskeyRepository implements PasskeyRepository {
  constructor(private readonly db: Database) {}

  async count(): Promise<number> {
    const [row] = await this.db.select({ n: count() }).from(passkeys);
    return row?.n ?? 0;
  }

  async list(): Promise<Passkey[]> {
    return (await this.db.select().from(passkeys).orderBy(passkeys.createdAt)).map(toPasskey);
  }

  async findById(id: string): Promise<Passkey | null> {
    const [row] = await this.db.select().from(passkeys).where(eq(passkeys.id, id));
    return row ? toPasskey(row) : null;
  }

  async add(p: NewPasskey): Promise<void> {
    await this.db.insert(passkeys).values({ ...p, publicKey: Buffer.from(p.publicKey) });
  }

  async recordUse(id: string, counter: number, at: Date): Promise<void> {
    await this.db.update(passkeys).set({ counter, lastUsedAt: at, updatedAt: sql`now()` }).where(eq(passkeys.id, id));
  }
}
