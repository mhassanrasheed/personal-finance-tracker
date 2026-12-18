import type { CategoryNode } from "./categories";
import type { Institution } from "./institutions";

/**
 * Port: how the domain asks for reference data to be stored. The data layer implements it
 * (see src/data/repositories), so this module never knows about SQL or Drizzle.
 */
export interface ReferenceDataRepository {
  /**
   * Insert or update institutions and the category tree in one atomic step, matching rows on
   * their stable id/slug. User edits to a category's name, colour or icon must be kept.
   */
  upsertReferenceData(institutions: readonly Institution[], categories: readonly CategoryNode[]): Promise<void>;
}
