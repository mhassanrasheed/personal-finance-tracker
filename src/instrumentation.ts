/** Runs once when the Next.js server starts. Starts background syncing on the Node.js runtime only. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startBackgroundSync } = await import("@/features/background-sync");
    startBackgroundSync();
  }
}
