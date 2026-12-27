import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { migrate } from "drizzle-orm/neon-http/migrator";
import { seedFixtures } from "@/db/fixtures";
import * as schema from "@/db/schema";
import { disposableTestDatabaseUrl } from "./database-guard";

/**
 * Resets the E2E database (a dedicated Neon branch) to a freshly migrated and
 * seeded state before the web server starts. Refuses to touch a database that
 * any other variable of the environment also names.
 */
export default async function globalSetup(): Promise<void> {
  const url = disposableTestDatabaseUrl(process.env);

  const sql = neon(url);
  await sql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
  await sql`DROP SCHEMA IF EXISTS public CASCADE`;
  await sql`CREATE SCHEMA public`;

  const db = drizzle({ client: sql, schema });
  await migrate(db, { migrationsFolder: "./drizzle" });
  await seedFixtures(db);
}
