import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Enforces the layering described in docs/architecture.md ("Layers and module rules").
 *
 *   app  ->  features  ->  data  ->  domain
 *                     \->  components (ui, layout)
 *
 * Dependencies only point inwards, towards domain. Domain depends on nothing but itself.
 */
const root = join(__dirname, "..", "..");
const src = join(root, "src");

type Layer = "app" | "features" | "components" | "data" | "domain";
const LAYERS: Layer[] = ["app", "features", "components", "data", "domain"];

/** Which layers each layer may import from (its own layer is always allowed). */
const ALLOWED: Record<Layer, Layer[]> = {
  domain: [],
  data: ["domain"],
  components: ["domain"],
  features: ["data", "domain", "components"],
  app: ["features", "components"],
};

/** Third-party packages the domain may use. Anything else means I/O or framework code leaked in. */
const DOMAIN_PACKAGES = ["zod"];
/** UI frameworks must stay out of the data layer. */
const UI_PACKAGES = /^(react|react-dom|next|lucide-react)(\/|$)/;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(name) ? [p] : [];
  });
}

function imports(file: string): string[] {
  return [...readFileSync(file, "utf8").matchAll(/(?:from|import)\s+["']([^"']+)["']/g)].map((m) => m[1] ?? "");
}

/** Absolute path an internal import points to, or null for a package import. */
function target(file: string, spec: string): string | null {
  if (spec.startsWith("@/")) return join(src, spec.slice(2));
  if (spec.startsWith(".")) return resolve(dirname(file), spec);
  return null;
}

/** Files at the top of src that Next.js requires there; they belong to the app layer. */
const APP_ROOT_FILES = ["proxy.ts", "instrumentation.ts"];

function layerOf(path: string): Layer | null {
  const rel = relative(src, path);
  if (APP_ROOT_FILES.includes(rel)) return "app";
  const top = rel.split("/")[0] as Layer;
  return LAYERS.includes(top) ? top : null;
}

const all = files(src);
const fileName = (f: string) => relative(root, f);

describe("layer boundaries", () => {
  it("every source file belongs to a known layer", () => {
    const stray = all.filter((f) => layerOf(f) === null).map(fileName);
    expect(stray).toEqual([]);
  });

  for (const layer of LAYERS) {
    it(`${layer} imports only from ${[layer, ...ALLOWED[layer]].join(", ")}`, () => {
      const bad: string[] = [];
      for (const file of all.filter((f) => layerOf(f) === layer)) {
        for (const spec of imports(file)) {
          const t = target(file, spec);
          if (t === null) continue;
          const to = layerOf(t);
          if (to !== layer && !ALLOWED[layer].includes(to as Layer)) bad.push(`${fileName(file)} -> ${spec}`);
        }
      }
      expect(bad).toEqual([]);
    });
  }

  it("domain uses no framework, database or Node packages", () => {
    const bad = all
      .filter((f) => layerOf(f) === "domain")
      .flatMap((f) => imports(f).filter((s) => target(f, s) === null && !DOMAIN_PACKAGES.includes(s)).map((s) => `${fileName(f)} -> ${s}`));
    expect(bad).toEqual([]);
  });

  it("data layer does not use UI frameworks", () => {
    const bad = all
      .filter((f) => layerOf(f) === "data")
      .flatMap((f) => imports(f).filter((s) => UI_PACKAGES.test(s)).map((s) => `${fileName(f)} -> ${s}`));
    expect(bad).toEqual([]);
  });
});

describe("feature modules", () => {
  it("the app layer imports features only through their public entry (index, or edge for the proxy)", () => {
    const appFiles = all.filter((f) => layerOf(f) === "app");
    expect(appFiles.length).toBeGreaterThan(0);
    for (const file of appFiles) {
      const deep = imports(file).filter((i) => /^@\/features\/[^/]+\/.+/.test(i) && !/^@\/features\/[^/]+\/edge$/.test(i));
      expect(deep, fileName(file)).toEqual([]);
    }
  });

  it("only the proxy uses a feature's edge entry", () => {
    const users = all.filter((f) => imports(f).some((i) => /^@\/features\/[^/]+\/edge$/.test(i))).map(fileName);
    expect(users.every((f) => f === "src/proxy.ts")).toBe(true);
  });

  it("features do not import other features' internals", () => {
    for (const file of all.filter((f) => layerOf(f) === "features")) {
      const own = relative(join(src, "features"), file).split("/")[0];
      const bad = imports(file).filter((spec) => {
        const t = target(file, spec);
        if (!t || layerOf(t) !== "features") return false;
        const [feature, ...rest] = relative(join(src, "features"), t).split("/");
        return feature !== own && rest.length > 0;
      });
      expect(bad, fileName(file)).toEqual([]);
    }
  });
});

describe("repository hygiene", () => {
  it("no source or test file is hidden by .gitignore", () => {
    const candidates = [...all, ...files(join(root, "test")), ...files(join(root, "scripts"))].map(fileName);
    let ignored = "";
    try {
      ignored = execFileSync("git", ["check-ignore", "--no-index", ...candidates], { cwd: root, encoding: "utf8" });
    } catch (e) {
      // Exit code 1 means "nothing ignored"; anything else (e.g. git missing) is a real failure.
      const err = e as { status?: number; stdout?: string };
      if (err.status !== 1) throw e;
      ignored = err.stdout ?? "";
    }
    expect(ignored.split("\n").filter(Boolean)).toEqual([]);
  });
});
