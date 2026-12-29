export const MAX_CATEGORY_NAME = 40;

export class CategoryError extends Error {
  override name = "CategoryError";
}

/** A category name as typed, tidied. Throws with a message for the person when it can't be used. */
export function parseCategoryName(input: unknown): string {
  const name = typeof input === "string" ? input.trim().replace(/\s+/g, " ") : "";
  if (!name) throw new CategoryError("Enter a name.");
  if (name.length > MAX_CATEGORY_NAME) throw new CategoryError(`Use a name of up to ${MAX_CATEGORY_NAME} letters.`);
  return name;
}

/**
 * The stable key for a category you add, e.g. "own-pets" or "transport.own-bike-hire". The "own-" keeps it clear
 * of the app's categories, which match on theirs, including any added later.
 */
export function slugFor(name: string, parentSlug: string | null, taken: ReadonlySet<string>): string {
  const words = name
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const base = `${parentSlug ? `${parentSlug}.` : ""}own-${words || "category"}`;
  let slug = base;
  for (let n = 2; taken.has(slug); n += 1) slug = `${base}-${n}`;
  return slug;
}
