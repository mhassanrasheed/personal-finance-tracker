import { beforeEach, describe, expect, it } from "vitest";
import { addCategory, canRename, type CategoryRepository, categoryTree, deleteCategory, type ManagedCategory, renameCategory, slugFor } from "../../src/domain/categories";

const cat = (id: string, p: Partial<ManagedCategory> = {}): ManagedCategory => ({
  id,
  slug: id,
  name: id[0]!.toUpperCase() + id.slice(1),
  parentId: null,
  isSpending: true,
  isSystem: true,
  payments: 0,
  hasLimit: false,
  ...p,
});

class FakeRepo implements CategoryRepository {
  removed: [string, string][] = [];
  constructor(public rows: ManagedCategory[]) {}
  async list() {
    return this.rows;
  }
  async add(c: { slug: string; name: string; parentId: string | null; isSpending: boolean }) {
    this.rows = [...this.rows, cat(c.slug, { ...c, isSystem: false })];
  }
  async rename(id: string, name: string) {
    this.rows = this.rows.map((c) => (c.id === id ? { ...c, name } : c));
  }
  async remove(id: string, moveTo: string) {
    this.removed.push([id, moveTo]);
    return true;
  }
}

describe("your categories", () => {
  let repo: FakeRepo;
  beforeEach(() => {
    repo = new FakeRepo([
      cat("transport"),
      cat("fuel", { slug: "transport.fuel", parentId: "transport", payments: 2 }),
      cat("other"),
      cat("loans", { isSpending: false }),
      cat("income", { isSpending: false }),
      cat("pets", { slug: "own-pets", isSystem: false, payments: 3 }),
    ]);
  });

  it("makes a key that can't meet one of the app's, or another of yours", () => {
    expect(slugFor("Pets & Vets", null, new Set())).toBe("own-pets-vets");
    expect(slugFor("Café", "eating-out", new Set())).toBe("eating-out.own-cafe");
    expect(slugFor("بلی", null, new Set())).toBe("own-category");
    expect(slugFor("Pets", null, new Set(["own-pets", "own-pets-2"]))).toBe("own-pets-3");
  });

  it("adds one on its own as spending, or inside another as that one counts", async () => {
    await addCategory(repo, { name: "  Side   projects ", parentId: null });
    expect(repo.rows.at(-1)).toMatchObject({ name: "Side projects", slug: "own-side-projects", parentId: null, isSpending: true });
    await addCategory(repo, { name: "Dividends", parentId: "income" });
    expect(repo.rows.at(-1)).toMatchObject({ slug: "income.own-dividends", parentId: "income", isSpending: false });
  });

  it("refuses an empty, long or used name, and a place that can't hold yours", async () => {
    await expect(addCategory(repo, { name: " ", parentId: null })).rejects.toThrow("Enter a name.");
    await expect(addCategory(repo, { name: "x".repeat(41), parentId: null })).rejects.toThrow("up to 40");
    await expect(addCategory(repo, { name: "FUEL", parentId: null })).rejects.toThrow("already a category called Fuel");
    for (const parentId of ["loans", "fuel", "gone"]) await expect(addCategory(repo, { name: "New", parentId })).rejects.toThrow("Pick another category");
  });

  it("renames without touching the key, and keeps names other pages use", async () => {
    await renameCategory(repo, "transport", "Getting around");
    expect(repo.rows[0]).toMatchObject({ name: "Getting around", slug: "transport" });
    await renameCategory(repo, "pets", "PETS");
    expect(repo.rows.at(-1)!.name).toBe("PETS");
    await expect(renameCategory(repo, "loans", "Debts")).rejects.toThrow("fixed");
    await expect(renameCategory(repo, "pets", "other")).rejects.toThrow("already");
    expect(canRename(cat("x", { isSpending: false, isSystem: false }))).toBe(true);
  });

  it("deletes only yours, once empty, with somewhere for its payments to go", async () => {
    expect(await deleteCategory(repo, "pets", "other")).toEqual({ name: "Pets", movedTo: "Other", payments: 3 });
    expect(repo.removed).toEqual([["pets", "other"]]);
    await expect(deleteCategory(repo, "transport", "other")).rejects.toThrow("Only categories you added");
    await expect(deleteCategory(repo, "pets", "pets")).rejects.toThrow("Pick another");
    await expect(deleteCategory(repo, "pets", "gone")).rejects.toThrow("Pick another");
    await addCategory(repo, { name: "Vet", parentId: "pets" });
    await expect(deleteCategory(repo, "pets", "other")).rejects.toThrow("inside it first");
  });

  it("counts a parent's payments with its subcategories'", () => {
    expect(categoryTree(repo.rows)[0]).toMatchObject({ id: "transport", totalPayments: 2, children: [{ id: "fuel" }] });
  });
});
