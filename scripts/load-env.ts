import { existsSync } from "node:fs";

/** Loads .env for command-line scripts (Next.js loads it itself for the app). */
export function loadEnv(path = ".env") {
  if (existsSync(path)) process.loadEnvFile(path);
}
