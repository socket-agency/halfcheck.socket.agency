import { describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { createTestDb } from "../../helpers/test-db";

describe("drizzle migrations on PGlite", () => {
  it("applies every migration in journal order", async () => {
    const { db, appliedTags } = await createTestDb();

    const tables = await db.execute<{ table_name: string }>(sql`
      select table_name from information_schema.tables
      where table_schema = 'public' order by table_name
    `);
    const names = tables.rows.map((r: { table_name: string }) => r.table_name);

    expect(appliedTags[0]).toBe("0000_pink_squadron_sinister");
    expect(names).toContain("users");
    expect(names).toContain("tasks");
    expect(names).toContain("chat_messages");
    expect(names).toContain("repositories");
    expect(names).toContain("features");
    expect(names).toContain("agent_sessions");
  });

  it("indexes the comments for the sessions that ask for them every few seconds", async () => {
    const { db } = await createTestDb();
    const indexes = await db.execute<{ indexdef: string }>(sql`select indexdef from pg_indexes where tablename = 'comments'`);
    const indexed = indexes.rows.map(({ indexdef }: { indexdef: string }) => indexdef.match(/\(.*\)/)?.[0]);
    expect(indexed).toEqual(expect.arrayContaining(["(task_id, seq)", "(seq)"]));
  });

  it("stops at the requested tag when asked", async () => {
    const { db, appliedTags } = await createTestDb({ upToTag: "0011_check_constraints" });

    expect(appliedTags.at(-1)).toBe("0011_check_constraints");

    const checks = await db.execute<{ conname: string }>(sql`
      select conname from pg_constraint where conname = 'users_role_check'
    `);
    expect(checks.rows).toHaveLength(1);
  });
});
