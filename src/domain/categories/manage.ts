import { CategoryError, parseCategoryName, slugFor } from "./names";

export interface ManagedCategory {
  id: string;
  slug: string;
  name: string;
  parentId: string | null;
  isSpending: boolean;
  /** One of the app's own; false for the ones you added. */
  isSystem: boolean;
  /** Payments filed directly under it, not counting its subcategories. */
  payments: number;
  /** It has a monthly limit on the Budgets page. */
  hasLimit: boolean;
}

/** Port: storage for the Categories page. Implemented in src/data/categories. */
export interface CategoryRepository {
  /** Every category in use, in the app's order. */
  list(): Promise<ManagedCategory[]>;
  add(category: { slug: string; name: string; parentId: string | null; isSpending: boolean }): Promise<void>;
  rename(id: string, name: string): Promise<void>;
  /**
   * Deletes one of your categories, first moving its payments, rules and learned shops to another. Who chose
   * each payment's category stays as it was. Its budget goes. False when either is gone or it isn't yours.
   */
  remove(id: string, moveToId: string): Promise<boolean>;
}

type Shape = Pick<ManagedCategory, "slug" | "parentId" | "isSpending" | "isSystem">;

/**
 * Whether a category can hold ones you add. Loans, transfers and savings can't: their pages work from a fixed
 * set of subcategories, and wouldn't know what a new one means.
 */
export const canHoldYours = (c: Shape) => c.parentId === null && (c.isSpending || c.slug === "income");

/** The app's own transfers, loans, savings and income keep their names, as other pages call them by these. */
export const canRename = (c: Shape) => c.isSpending || !c.isSystem;

const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Names are unique across the whole list, as some pages show a subcategory without its parent. */
function checkFree(name: string, others: readonly ManagedCategory[]) {
  const clash = others.find((c) => sameName(c.name, name));
  if (clash) throw new CategoryError(`There is already a category called ${clash.name}.`);
}

/** Adds a category, on its own (counted as spending) or inside another (counted as that one is). */
export async function addCategory(repo: CategoryRepository, input: { name: unknown; parentId: string | null }): Promise<string> {
  const name = parseCategoryName(input.name);
  const all = await repo.list();
  checkFree(name, all);
  const parent = input.parentId === null ? null : all.find((c) => c.id === input.parentId);
  if (parent === undefined || (parent && !canHoldYours(parent))) throw new CategoryError("Pick another category to put it in.");
  await repo.add({
    slug: slugFor(name, parent?.slug ?? null, new Set(all.map((c) => c.slug))),
    name,
    parentId: parent?.id ?? null,
    isSpending: parent?.isSpending ?? true,
  });
  return name;
}

/** Changes a category's name only. Its key stays, so rules, budgets and everything filed under it are untouched. */
export async function renameCategory(repo: CategoryRepository, id: string, input: unknown): Promise<string> {
  const name = parseCategoryName(input);
  const all = await repo.list();
  const category = all.find((c) => c.id === id);
  if (!category) throw new CategoryError("That category no longer exists.");
  if (!canRename(category)) throw new CategoryError("That category's name is fixed.");
  checkFree(name, all.filter((c) => c.id !== id));
  await repo.rename(id, name);
  return name;
}

export async function deleteCategory(repo: CategoryRepository, id: string, moveToId: string): Promise<{ name: string; movedTo: string; payments: number }> {
  const all = await repo.list();
  const category = all.find((c) => c.id === id);
  if (!category) throw new CategoryError("That category no longer exists.");
  if (category.isSystem) throw new CategoryError("Only categories you added can be deleted.");
  if (all.some((c) => c.parentId === id)) throw new CategoryError("Delete the categories inside it first.");
  const target = all.find((c) => c.id === moveToId);
  if (!target || target.id === id) throw new CategoryError("Pick another category for its payments.");
  if (!(await repo.remove(id, moveToId))) throw new CategoryError("That category no longer exists.");
  return { name: category.name, movedTo: target.name, payments: category.payments };
}

export interface CategoryBranch extends ManagedCategory {
  children: ManagedCategory[];
  /** Its own payments and its subcategories'. */
  totalPayments: number;
}

/** The list as a tree, keeping its order. */
export function categoryTree(all: readonly ManagedCategory[]): CategoryBranch[] {
  return all
    .filter((c) => c.parentId === null)
    .map((c) => {
      const children = all.filter((x) => x.parentId === c.id);
      return { ...c, children, totalPayments: children.reduce((n, x) => n + x.payments, c.payments) };
    });
}
