import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const steps = vi.hoisted(() => ({ fail: false }));
vi.mock("@/domain/categorisation", () => ({
  categoriseTransactions: async () => {
    if (steps.fail) throw new TypeError("fake failure");
  },
}));
vi.mock("@/domain/classification", () => ({ classifyTransactions: async () => {} }));
vi.mock("@/domain/transfers", () => ({ linkTransfers: async () => {}, unpairRemittanceFunding: async () => {} }));
vi.mock("@/data", () => {
  class Repo {}
  return { getDb: () => ({}), DrizzleCategorisationRepository: Repo, DrizzleClassificationRepository: Repo, DrizzleTransferRepository: Repo };
});

import { postProcess, postProcessingFailed } from "../../src/features/post-processing";

describe("postProcess", () => {
  beforeEach(() => vi.spyOn(console, "error").mockImplementation(() => {}));

  it("never throws, and remembers a failure until a run works", async () => {
    expect(postProcessingFailed()).toBe(false);
    steps.fail = true;
    await postProcess();
    expect(postProcessingFailed()).toBe(true);
    steps.fail = false;
    await postProcess();
    expect(postProcessingFailed()).toBe(false);
  });
});
