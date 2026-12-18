import { migrate } from "drizzle-orm/node-postgres/migrator";
import { createDatabase } from "../src/data/db/client";
import { loadEnv } from "./load-env";

loadEnv();
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set. Copy .env.example to .env and fill it in.");

const { db, close } = createDatabase(url);
try {
  // The migrator is typed for its own driver; createDatabase returns the shared Database type.
  await migrate(db as unknown as Parameters<typeof migrate>[0], { migrationsFolder: "drizzle" });
  console.log("Migrations applied.");
} finally {
  await close();
}
