import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { assertSafeToWipe, FIXTURE_API_KEY, FIXTURE_USERS, seedFixtures, truncateAllTables } from "./fixtures";
import * as schema from "./schema";

// Resets the development database to the shared fixture set. Re-runnable:
// every public table is truncated first. Refuses to run in production, and
// refuses a database that holds real accounts unless `--wipe=<host>` names it.
async function main(): Promise<void> {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Seed script must not run in production.");
  }
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is not set.");
  }

  const db = drizzle({ client: neon(databaseUrl), schema });
  const confirmedHost = process.argv.find((arg) => arg.startsWith("--wipe="))?.slice("--wipe=".length);
  await assertSafeToWipe(db, { databaseHost: new URL(databaseUrl).hostname, confirmedHost });

  console.log("Clearing tables...");
  await truncateAllTables(db);

  console.log("Seeding fixtures...");
  const seeded = await seedFixtures(db);

  console.log("Seed complete.");
  console.log("  Agencies: acme, pixel-studio");
  console.log("  Projects: website-redesign, mobile-app (acme); brand-identity (pixel-studio)");
  for (const [key, user] of Object.entries(FIXTURE_USERS)) {
    console.log(`  ${key.padEnd(7)} ${user.email} / ${user.password}`);
  }
  console.log(`  MCP key (owner, acme, id ${seeded.apiKeyId}): ${FIXTURE_API_KEY}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
