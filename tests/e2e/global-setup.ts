import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { migrate } from "drizzle-orm/neon-http/migrator";
import { seedFixtures } from "@/db/fixtures";
import * as schema from "@/db/schema";

/**
 * Resets the E2E database (a dedicated Neon branch) to a freshly migrated and
 * seeded state before the web server starts. Refuses to touch anything that
 * looks like the production database.
 */
export default async function globalSetup(): Promise<void> {
  const url = process.env.DATABASE_URL_TEST;
  if (!url) {
    throw new Error("DATABASE_URL_TEST is not set; point it at a disposable Neon branch.");
  }
  if (url === process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL_TEST must differ from DATABASE_URL (refusing to wipe production).");
  }

  const sql = neon(url);
  await sql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
  await sql`DROP SCHEMA IF EXISTS public CASCADE`;
  await sql`CREATE SCHEMA public`;

  const db = drizzle({ client: sql, schema });
  await migrate(db, { migrationsFolder: "./drizzle" });
  await seedFixtures(db);
}
