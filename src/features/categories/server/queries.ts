import "server-only";
import { DrizzleCategoryRepository, DrizzleRuleRepository, getDb } from "@/data";
import { categoryTree } from "@/domain/categories";
import { requireSession } from "@/features/auth";

export async function loadCategories() {
  await requireSession();
  return categoryTree(await new DrizzleCategoryRepository(getDb()).list());
}

export async function loadRules() {
  await requireSession();
  return new DrizzleRuleRepository(getDb()).listRules();
}
