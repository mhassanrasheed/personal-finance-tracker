import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import type { Database } from "../../src/data/db/client";
import { accounts, categories, connections, merchants, recurringChoices, transactions } from "../../src/data/db/schema";
import { DrizzleRecurringRepository } from "../../src/data/recurring";
import { DrizzleReferenceDataRepository } from "../../src/data/repositories/drizzle-reference-data-repository";
import { loadRecurring, renameRecurring, setRecurringKind } from "../../src/domain/recurring";
import { seedReferenceData } from "../../src/domain/reference-data";
import { createTestDb } from "../helpers/db";

describe("DrizzleRecurringRepository (PGlite)", () => {
  let db: Database;
  let repo: DrizzleRecurringRepository;
  let accountId: string;
  let n = 0;

  beforeEach(async () => {
    ({ db } = await createTestDb());
    await seedReferenceData(new DrizzleReferenceDataRepository(db));
    repo = new DrizzleRecurringRepository(db);
    const [c] = await db.insert(connections).values({ institutionId: "starling", integration: "starling_pat" }).returning();
    const [a] = await db.insert(accounts).values({ connectionId: c!.id, externalId: "a", type: "current", displayName: "Current" }).returning();
    accountId = a!.id;
  });

  async function payment(localDate: string, slug: string | null, x: Partial<typeof transactions.$inferInsert> = {}) {
    const [c] = slug ? await db.select().from(categories).where(eq(categories.slug, slug)) : [];
    const id = `t${++n}`;
    const [t] = await db
      .insert(transactions)
      .values({ accountId, externalId: id, status: "booked", occurredAt: new Date(`${localDate}T12:00:00Z`), localDate, amountMinor: -999, currency: "GBP", description: "EXAMPLE STREAM 123", descriptionRaw: "x", fingerprint: id, kind: "card_purchase", categoryId: c?.id, ...x })
      .returning();
    return t!.id;
  }

  it("reads payments out, without transfers, repayments, loans, refunds and replaced rows", async () => {
    const [m] = await db.insert(merchants).values({ normalisedKey: "example", displayName: "Example" }).returning();
    const kept = await payment("2030-01-05", "subscriptions", { merchantId: m!.id });
    await payment("2030-01-06", null);
    await payment("2030-01-07", "loans.lent", { kind: "standing_order" });
    for (const kind of ["internal_transfer", "savings_transfer", "card_repayment", "flex_repayment", "remittance"] as const) await payment("2030-01-07", null, { kind });
    await payment("2030-01-07", "shopping", { amountMinor: 999 });
    await payment("2030-01-07", "shopping", { status: "reversed" });
    await payment("2030-01-08", "shopping", { supersededById: kept });
    const rows = await repo.payments();
    expect(rows.map((r) => [r.payeeKey, r.payee, r.amountMinor, r.categorySlug])).toEqual(
      expect.arrayContaining([
        ["example", "Example", 999, "subscriptions"],
        ["example stream", "EXAMPLE STREAM 123", 999, null],
      ]),
    );
    expect(rows).toHaveLength(2);
    expect(await repo.accountsThrough()).toEqual(new Map([[accountId, "2030-01-08"]]));
  });

  it("keeps one decision per series, and drops it when nothing is left to say", async () => {
    const ids = [await payment("2030-01-05", "shopping"), await payment("2030-02-05", "shopping"), await payment("2030-03-05", "shopping")];
    const item = async () => (await loadRecurring(repo, "2030-03-10")).items[0];
    expect(await item()).toMatchObject({ kind: "unsure" });
    await setRecurringKind(repo, ids[1]!, "subscription", "2030-03-10");
    await renameRecurring(repo, ids[2]!, "Telly", "2030-03-10");
    expect(await item()).toMatchObject({ kind: "subscription", name: "Telly" });
    expect(await db.select().from(recurringChoices)).toHaveLength(1);
    await renameRecurring(repo, ids[0]!, "", "2030-03-10");
    await setRecurringKind(repo, ids[0]!, "auto", "2030-03-10");
    expect(await db.select().from(recurringChoices)).toHaveLength(0);
  });
});
