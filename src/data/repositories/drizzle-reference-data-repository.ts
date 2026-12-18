import { sql } from "drizzle-orm";
import type { CategoryNode, Institution, ReferenceDataRepository } from "@/domain/reference-data";
import type { Database } from "../db/client";
import { categories, institutions } from "../db/schema";

export class DrizzleReferenceDataRepository implements ReferenceDataRepository {
  constructor(private readonly db: Database) {}

  async upsertReferenceData(institutionList: readonly Institution[], tree: readonly CategoryNode[]): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx
        .insert(institutions)
        .values([...institutionList])
        .onConflictDoUpdate({
          target: institutions.id,
          set: { name: sql`excluded.name`, kind: sql`excluded.kind`, integration: sql`excluded.integration` },
        });

      // Only system fields are refreshed on conflict, so names the user changed are kept.
      for (const [i, parent] of tree.entries()) {
        const [row] = await tx
          .insert(categories)
          .values({ slug: parent.slug, name: parent.name, isSpending: parent.isSpending, isSystem: true, sortOrder: i })
          .onConflictDoUpdate({
            target: categories.slug,
            set: { parentId: null, isSpending: parent.isSpending, isSystem: true, sortOrder: i },
          })
          .returning({ id: categories.id });

        for (const [j, child] of (parent.children ?? []).entries()) {
          await tx
            .insert(categories)
            .values({
              slug: child.slug,
              name: child.name,
              parentId: row!.id,
              isSpending: parent.isSpending,
              isSystem: true,
              sortOrder: j,
            })
            .onConflictDoUpdate({
              target: categories.slug,
              set: { parentId: row!.id, isSpending: parent.isSpending, isSystem: true, sortOrder: j },
            });
        }
      }
    });
  }
}
