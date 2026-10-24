import { readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { sql } from "drizzle-orm";
import * as schema from "@/db/schema";

const MIGRATIONS_DIR = path.resolve(__dirname, "../../drizzle");

interface JournalEntry {
  idx: number;
  tag: string;
  when: number;
  breakpoints: boolean;
}

export function readJournal(): JournalEntry[] {
  const journal = JSON.parse(
    readFileSync(path.join(MIGRATIONS_DIR, "meta/_journal.json"), "utf8"),
  ) as { entries: JournalEntry[] };
  return journal.entries;
}

/**
 * Applies the SQL migrations from ./drizzle in journal order, splitting each
 * file on drizzle's `--> statement-breakpoint` marker. Stops after `upToTag`
 * when given, so tests can stage legacy rows before a later migration runs.
 */
export async function applyMigrations(
  client: PGlite,
  options: { upToTag?: string; fromIdx?: number } = {},
): Promise<string[]> {
  const applied: string[] = [];
  for (const entry of readJournal()) {
    if (options.fromIdx !== undefined && entry.idx < options.fromIdx) continue;
    const file = readFileSync(path.join(MIGRATIONS_DIR, `${entry.tag}.sql`), "utf8");
    const statements = file
      .split("--> statement-breakpoint")
      .map((s) => s.trim())
      .filter(Boolean);
    for (const statement of statements) {
      await client.exec(statement);
    }
    applied.push(entry.tag);
    if (options.upToTag && entry.tag === options.upToTag) break;
  }
  return applied;
}

export type TestDb = ReturnType<typeof drizzle<typeof schema>>;

export async function createTestDb(options: { upToTag?: string } = {}) {
  const client = new PGlite();
  const appliedTags = await applyMigrations(client, options);
  const db = drizzle({ client, schema });
  return { client, db, appliedTags };
}

/** Empties every table in the public schema; keeps structure and migrations. */
export async function truncateAll(db: TestDb): Promise<void> {
  const result = await db.execute<{ table_name: string }>(sql`
    select table_name from information_schema.tables
    where table_schema = 'public' and table_type = 'BASE TABLE'
  `);
  const names = result.rows.map((r: { table_name: string }) => `"${r.table_name}"`);
  if (names.length === 0) return;
  await db.execute(sql.raw(`TRUNCATE ${names.join(", ")} RESTART IDENTITY CASCADE`));
}
