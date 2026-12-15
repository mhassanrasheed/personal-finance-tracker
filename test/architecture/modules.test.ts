import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Guards the module boundaries described in docs/architecture.md:
 * - route files in src/app stay thin and import pages only from a feature's public index
 * - a feature never reaches into another feature's internals
 * - shared code (components, db, domain, ...) never depends on features or routes
 */
const root = join(__dirname, "..", "..");
const src = join(root, "src");

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(name) ? [p] : [];
  });
}

function imports(file: string): string[] {
  return [...readFileSync(file, "utf8").matchAll(/from\s+["']([^"']+)["']/g)].map((m) => m[1] ?? "");
}

describe("module boundaries", () => {
  it("route pages import features only through their public index", () => {
    const pages = files(join(src, "app")).filter((f) => /page\.tsx$/.test(f));
    expect(pages.length).toBeGreaterThan(0);
    for (const page of pages) {
      const deep = imports(page).filter((i) => /^@\/features\/[^/]+\/.+/.test(i));
      expect(deep, relative(root, page)).toEqual([]);
    }
  });

  it("features do not import other features' internals", () => {
    for (const file of files(join(src, "features"))) {
      const own = relative(join(src, "features"), file).split("/")[0];
      const bad = imports(file).filter((i) => {
        const m = i.match(/^@\/features\/([^/]+)(\/.+)?$/);
        return m !== null && m[1] !== own && m[2] !== undefined;
      });
      expect(bad, relative(root, file)).toEqual([]);
    }
  });

  it("shared code never imports features or routes", () => {
    const shared = readdirSync(src).filter((d) => !["app", "features"].includes(d) && statSync(join(src, d)).isDirectory());
    for (const file of shared.flatMap((d) => files(join(src, d)))) {
      const bad = imports(file).filter((i) => /^@\/(features|app)(\/|$)/.test(i));
      expect(bad, relative(root, file)).toEqual([]);
    }
  });
});
