import { countCategories, DEFAULT_CATEGORIES } from "./categories";
import { DEFAULT_INSTITUTIONS } from "./institutions";
import type { ReferenceDataRepository } from "./repository";

export interface SeedResult {
  institutions: number;
  categories: number;
}

/** Make sure the supported institutions and default categories exist. Safe to run repeatedly. */
export async function seedReferenceData(repo: ReferenceDataRepository): Promise<SeedResult> {
  await repo.upsertReferenceData(DEFAULT_INSTITUTIONS, DEFAULT_CATEGORIES);
  return { institutions: DEFAULT_INSTITUTIONS.length, categories: countCategories(DEFAULT_CATEGORIES) };
}
