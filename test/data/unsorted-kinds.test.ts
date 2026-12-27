import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { DrizzleCategorisationRepository } from "../../src/data/categorisation";
import { DrizzleClassificationRepository } from "../../src/data/classification";
import { DrizzleDashboardRepository } from "../../src/data/dashboard";
import type { Database } from "../../src/data/db/client";
import { categories, transactions } from "../../src/data/db/schema";
import { DrizzleImportRepository, readCsvStatement } from "../../src/data/importers";
import { DrizzleReferenceDataRepository } from "../../src/data/repositories/drizzle-reference-data-repository";
import { DrizzleTransactionQueryRepository } from "../../src/data/repositories/drizzle-transaction-query-repository";
import { DrizzleAiReviewRepository, DrizzleReviewRepository } from "../../src/data/review";
import { applyReviewResult, categoriseTransactions } from "../../src/domain/categorisation";
import { classifyTransactions } from "../../src/domain/classification";
import { isMoneyIn, loadDashboard, spendOf } from "../../src/domain/dashboard";
import { rowsFor } from "../../src/domain/figures";
import { importStatement } from "../../src/domain/importing";
import { seedReferenceData } from "../../src/domain/reference-data";
import { recategoriseTransaction } from "../../src/domain/review";
import { loadSavings } from "../../src/domain/savings";
import { createTestDb } from "../helpers/db";

const csv = (rows: string[]) => Buffer.from(["Number,Date,Account,Amount,Subcategory,Memo", ...rows].join("\n"));
const RENT = ",03/01/2030,00 00000,-650.00,Bill Payment,EXAMPLE LETTINGS";

describe("payments the bank gives no type for", () => {
  let db: Database;
  let slugId: (slug: string) => Promise<string>;

  beforeEach(async () => {
    ({ db } = await createTestDb());
    await seedReferenceData(new DrizzleReferenceDataRepository(db));
    slugId = async (slug) => (await db.select().from(categories).where(eq(categories.slug, slug)))[0]!.id;
  });

  const load = (...rows: string[]) => importStatement(readCsvStatement("barclays.csv", csv(rows)), new DrizzleImportRepository(db));
  const process = async (redo = false) => {
    await classifyTransactions(new DrizzleClassificationRepository(db), { redo });
    await categoriseTransactions(new DrizzleCategorisationRepository(db), { redo });
  };
  const all = () => db.select().from(transactions).orderBy(transactions.localDate);
  const file = async (id: string, slug: string, remember = false) => {
    const r = await recategoriseTransaction(new DrizzleReviewRepository(db), { transactionId: id, categoryId: await slugId(slug), remember });
    await categoriseTransactions(new DrizzleCategorisationRepository(db), { redo: r.ruleSaved });
  };
  const rows = () => new DrizzleDashboardRepository(db).rowsBetween("2030-01-01", "2030-02-28");
  const spent = async () => (await rows()).reduce((n, r) => n + spendOf(r), 0);

  it("counts rent filed by hand, and later payments to the same payee, on every page", async () => {
    await load(RENT);
    await process();
    const [rent] = await all();
    expect(rent!.kind).toBe("other");
    expect(await spent()).toBe(0);

    await file(rent!.id, "housing", true);
    expect(await spent()).toBe(65000);
    await load(RENT.replace("03/01", "03/02"));
    await process();
    expect(await spent()).toBe(130000);

    const repo = new DrizzleDashboardRepository(db);
    expect((await loadDashboard(repo, "month", "2030-02-28")).current.spentMinor).toBe(65000);
    expect((await loadSavings(repo, "2030-02-28")).months.map((m) => m.spentMinor)).toEqual([65000, 65000]);
    expect(rowsFor("spending.housing", await rows()).totalMinor).toBe(130000);
    expect((await new DrizzleTransactionQueryRepository(db).list({ page: 1, type: "spending" }, 10, 0)).totalOutMinor).toBe(-130000);
  });

  it("doesn't count a payment still waiting in Other", async () => {
    await load(RENT);
    await process();
    await process();
    expect((await all())[0]).toMatchObject({ kind: "other", needsReview: true });
    expect(await spent()).toBe(0);
  });

  it("follows the category when it is changed, and never touches a kind chosen by hand", async () => {
    await load(RENT);
    await process();
    const id = (await all())[0]!.id;
    await file(id, "transfers");
    expect((await all())[0]!.kind).toBe("internal_transfer");
    await file(id, "housing");
    expect(await spent()).toBe(65000);
    await file(id, "loans.lent");
    expect(await spent()).toBe(0);

    await db.update(transactions).set({ kind: "other", kindSource: "user" });
    await file(id, "housing");
    expect((await all())[0]).toMatchObject({ kind: "other", kindSource: "user" });
  });

  it("repairs rows filed before, survives re-running every rule, and takes money in as a refund or income", async () => {
    await load(RENT, ",04/01/2030,00 00000,20.00,Funds Transfer,EXAMPLE STORE", ",05/01/2030,00 00000,30.00,Funds Transfer,EXAMPLE EMPLOYER");
    await process();
    const [rent, back, pay] = await all();
    // Filed before kinds followed categories: only the category was saved.
    for (const [t, slug] of [[rent, "housing"], [back, "housing"], [pay, "income"]] as const)
      await db.update(transactions).set({ categoryId: await slugId(slug), categorySource: "user", needsReview: false }).where(eq(transactions.id, t!.id));
    for (const redo of [false, true, false]) {
      await process(redo);
      expect((await all()).map((t) => t.kind)).toEqual(["bank_transfer_out", "refund", "income"]);
    }
    expect(await spent()).toBe(63000);
    expect((await rows()).filter(isMoneyIn).map((r) => r.amountMinor)).toEqual([3000]);
  });

  it("follows an AI review answer, unless it only said Other and wasn't sure", async () => {
    await load(RENT, ",04/01/2030,00 00000,-20.00,Bill Payment,SOMETHING ELSE");
    await process();
    const [rent, unsure] = await all();
    const answer = { format: "finance-tracker/review-result", version: 1, batchId: rent!.id, results: [{ id: rent!.id, category: "housing", confidence: 0.9, createRule: false }, { id: unsure!.id, category: "other", confidence: 0.3 }] };
    await applyReviewResult(new DrizzleAiReviewRepository(db), JSON.stringify(answer));
    await categoriseTransactions(new DrizzleCategorisationRepository(db));
    expect((await all()).map((t) => t.kind)).toEqual(["bank_transfer_out", "other"]);
  });
});
