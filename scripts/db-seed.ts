import { createDatabase, DrizzleReferenceDataRepository } from "../src/data";
import { seedReferenceData } from "../src/domain/reference-data";
import { loadEnv } from "./load-env";

loadEnv();
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set. Copy .env.example to .env and fill it in.");

const { db, close } = createDatabase(url);
try {
  const result = await seedReferenceData(new DrizzleReferenceDataRepository(db));
  console.log(`Seeded ${result.institutions} institutions and ${result.categories} categories.`);
} finally {
  await close();
}
