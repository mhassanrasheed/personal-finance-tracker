import { describe, expect, it } from "vitest";
import {
  type CategoryNode,
  DEFAULT_CATEGORIES,
  DEFAULT_INSTITUTIONS,
  type Institution,
  type ReferenceDataRepository,
  seedReferenceData,
} from "../../src/domain/reference-data";

/** Pure domain tests: no database, just a fake repository. */
class FakeRepo implements ReferenceDataRepository {
  calls: { institutions: readonly Institution[]; categories: readonly CategoryNode[] }[] = [];
  async upsertReferenceData(institutions: readonly Institution[], categories: readonly CategoryNode[]) {
    this.calls.push({ institutions, categories });
  }
}

describe("reference data", () => {
  it("seeds every supported institution and the default categories in one call", async () => {
    const repo = new FakeRepo();
    const result = await seedReferenceData(repo);
    expect(repo.calls).toHaveLength(1);
    expect(repo.calls[0]!.institutions.map((i) => i.id).sort()).toEqual(["amex_uk", "barclays", "lemfi", "monzo", "starling"]);
    expect(result.institutions).toBe(DEFAULT_INSTITUTIONS.length);
  });

  it("uses unique slugs, and child slugs start with their parent's slug", () => {
    const slugs = DEFAULT_CATEGORIES.flatMap((c) => [c.slug, ...(c.children ?? []).map((k) => k.slug)]);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const parent of DEFAULT_CATEGORIES) {
      for (const child of parent.children ?? []) expect(child.slug.startsWith(`${parent.slug}.`), child.slug).toBe(true);
    }
  });

  it("treats transfers, repayments, savings and income as non-spending", () => {
    for (const slug of ["transfers", "debt-repayments", "savings-investments", "income", "international-transfers"]) {
      expect(DEFAULT_CATEGORIES.find((c) => c.slug === slug)?.isSpending, slug).toBe(false);
    }
  });
});
