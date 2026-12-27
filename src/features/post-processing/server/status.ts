import "server-only";

/** Kept on globalThis because the background timer and the pages are bundled apart but share one process. */
const FAILED = Symbol.for("finance-tracker.post-processing-failed");
type GlobalWithFlag = typeof globalThis & { [FAILED]?: boolean };

/** Whether the last run since the app started failed, leaving new transactions unsorted until one works. */
export const postProcessingFailed = (): boolean => (globalThis as GlobalWithFlag)[FAILED] ?? false;

export function setPostProcessingFailed(failed: boolean): void {
  (globalThis as GlobalWithFlag)[FAILED] = failed;
}
