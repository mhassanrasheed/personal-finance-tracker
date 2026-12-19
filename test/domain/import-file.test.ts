import { describe, expect, it } from "vitest";
import { importFileProblem, MAX_IMPORT_BYTES } from "../../src/domain/importing";

describe("importFileProblem", () => {
  it("accepts CSV files whatever the case of their ending", () => {
    expect(importFileProblem({ name: "export.csv", size: 10 })).toBeNull();
    expect(importFileProblem({ name: "EXPORT.CSV", size: MAX_IMPORT_BYTES })).toBeNull();
  });
  it("says what is wrong with anything else", () => {
    expect(importFileProblem(null)).toMatch(/Choose a CSV/);
    expect(importFileProblem({ name: "", size: 0 })).toMatch(/Choose a CSV/);
    expect(importFileProblem({ name: "export.pdf", size: 10 })).toMatch(/Only .csv/);
    expect(importFileProblem({ name: "export.csv", size: 0 })).toMatch(/empty/);
    expect(importFileProblem({ name: "export.csv", size: MAX_IMPORT_BYTES + 1 })).toMatch(/5 MB/);
  });
});
