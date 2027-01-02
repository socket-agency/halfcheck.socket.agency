import { beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { applyMigrations, createTestDb, readJournal, type TestDb } from "../../helpers/test-db";

const DEFAULT_AGENCY = "00000000-0000-4000-a000-000000000001";
const DEFAULT_PROJECT = "00000000-0000-4000-a000-000000000002";

type Row = Record<string, unknown>;
const rows = async (db: TestDb, query: ReturnType<typeof sql>): Promise<Row[]> =>
  (await db.execute(query)).rows as Row[];

describe("migration 0012 (multi-tenant) on a legacy database", () => {
  let db: TestDb;

  beforeAll(async () => {
    const created = await createTestDb({ upToTag: "0011_check_constraints" });
    db = created.db;

    // Legacy single-tenant rows, written with the pre-0012 column set.
    await db.execute(sql`
      insert into users (id, name, email, password, role, is_deleted) values
        ('10000000-0000-4000-a000-000000000001', 'Owner', 'owner@x.test', 'h', 'owner', false),
        ('10000000-0000-4000-a000-000000000002', 'Client', 'client@x.test', 'h', 'client', false),
        ('10000000-0000-4000-a000-000000000003', 'Gone', 'gone@x.test', 'h', 'client', true),
        ('10000000-0000-4000-a000-000000000004', 'Mixed', ' Mixed@X.Test ', 'h', 'client', false)
    `);
    await db.execute(sql`
      insert into tasks (id, title, status, priority, assignee, reviewer, position, created_by) values
        ('20000000-0000-4000-a000-000000000001', 'Agency task', 'todo', 'high', 'agency', 'client', 1000, '10000000-0000-4000-a000-000000000001'),
        ('20000000-0000-4000-a000-000000000002', 'Client task', 'backlog', 'low', 'client', null, 2000, '10000000-0000-4000-a000-000000000002'),
        ('20000000-0000-4000-a000-000000000003', 'Reviewed task', 'done', 'medium', 'agency', 'agency', 3000, '10000000-0000-4000-a000-000000000001')
    `);
    await db.execute(sql`
      insert into api_keys (user_id, name, key_hash, key_prefix, role)
      values
        ('10000000-0000-4000-a000-000000000001', 'k', 'hash', 'sk_live_prefix', 'owner'),
        ('10000000-0000-4000-a000-000000000001', 'lent to a client', 'hash-2', 'sk_live_lent', 'client')
    `);
    await db.execute(sql`
      insert into conversations (id, user_id) values ('conv-1', '10000000-0000-4000-a000-000000000001')
    `);

    await applyMigrations(created.client, { fromIdx: 12 });
  });

  it("is ordered after 0011 in the journal so the migrator applies it", () => {
    const entries = readJournal();
    const prev = entries.find((e) => e.tag === "0011_check_constraints")!;
    const next = entries.find((e) => e.idx === 12)!;
    expect(next.tag).toBe("0012_multi_tenant");
    expect(next.when).toBeGreaterThan(prev.when);
  });

  it("creates the default agency and project and backfills every task", async () => {
    const [agency] = await rows(db, sql`select slug from agencies where id = ${DEFAULT_AGENCY}`);
    expect(agency.slug).toBe("socket-agency");
    const [orphans] = await rows(db, sql`select count(*)::int as n from tasks where project_id is null`);
    expect(orphans.n).toBe(0);
    const [scoped] = await rows(db, sql`select count(*)::int as n from tasks where project_id = ${DEFAULT_PROJECT}`);
    expect(scoped.n).toBe(3);
  });

  it("turns owners into agency owners and every live user into a project member", async () => {
    const members = await rows(db, sql`select user_id, role from agency_members order by role`);
    expect(members).toEqual([{ user_id: "10000000-0000-4000-a000-000000000001", role: "owner" }]);

    const projectMembers = await rows(
      db,
      sql`select user_id, role from project_members order by user_id`,
    );
    expect(projectMembers).toEqual([
      { user_id: "10000000-0000-4000-a000-000000000001", role: "manager" },
      { user_id: "10000000-0000-4000-a000-000000000002", role: "client" },
      { user_id: "10000000-0000-4000-a000-000000000004", role: "client" },
    ]);
  });

  it("carries the old assignee into team", async () => {
    const teams = await rows(db, sql`select id, team from tasks order by id`);
    expect(teams.map((t) => t.team)).toEqual(["agency", "client", "agency"]);
  });

  it("archives the old reviewer values as system events before dropping the column", async () => {
    const events = await rows(
      db,
      sql`select task_id, actor_id, type, old_value, metadata from task_events order by task_id`,
    );
    expect(events).toHaveLength(2);
    for (const event of events) {
      expect(event.actor_id).toBeNull();
      expect(event.type).toBe("reviewer_changed");
      expect((event.metadata as Row).migration).toBe("0012_multi_tenant");
    }
    expect(events.map((e) => e.old_value)).toEqual(["client", "agency"]);
  });

  it("removes keys whose stored role was narrower than their holder's, instead of widening them", async () => {
    const keys = await rows(db, sql`select name from api_keys`);
    expect(keys.map((k) => k.name)).toEqual(["k"]);
  });

  it("scopes api keys and conversations to the default agency", async () => {
    const [key] = await rows(db, sql`select agency_id from api_keys`);
    expect(key.agency_id).toBe(DEFAULT_AGENCY);
    const [conversation] = await rows(db, sql`select agency_id from conversations`);
    expect(conversation.agency_id).toBe(DEFAULT_AGENCY);
  });

  it("lowercases and trims every stored email so sign-in matches the new normalized input", async () => {
    const [row] = await rows(db, sql`select email from users where id = '10000000-0000-4000-a000-000000000004'`);
    expect(row.email).toBe("mixed@x.test");
  });

  it("drops the single-tenant columns", async () => {
    const columns = await rows(
      db,
      sql`select table_name, column_name from information_schema.columns
          where table_schema = 'public'
            and ((table_name = 'users' and column_name in ('role', 'notification_prefs', 'last_digest_sent_at'))
              or (table_name = 'tasks' and column_name in ('assignee', 'reviewer'))
              or (table_name = 'api_keys' and column_name = 'role'))`,
    );
    expect(columns).toEqual([]);
  });

  it("ends with exactly the fourteen value CHECK constraints", async () => {
    const checks = await rows(
      db,
      sql`select conname from pg_constraint where contype = 'c' and connamespace = 'public'::regnamespace and conname like '%_check' order by conname`,
    );
    expect(checks.map((c) => c.conname)).toEqual([
      "agency_members_role_check",
      "chat_messages_role_check",
      "comments_created_via_check",
      "invites_role_check",
      "project_members_role_check",
      "projects_status_check",
      "saved_views_scope_check",
      "sent_emails_type_check",
      "task_events_type_check",
      "tasks_created_via_check",
      "tasks_priority_check",
      "tasks_reviews_passed_check",
      "tasks_status_check",
      "tasks_team_check",
    ]);
  });

  it("adds lookup indexes and a unique blob url per attachment", async () => {
    const indexes = await rows(
      db,
      sql`select indexname from pg_indexes where schemaname = 'public' and indexname in (
        'tasks_project_id_idx', 'tasks_project_status_position_idx',
        'agency_members_user_id_idx', 'project_members_user_id_idx',
        'api_keys_agency_id_idx', 'conversations_agency_user_idx',
        'saved_views_user_id_idx', 'attachments_url_unique'
      ) order by indexname`,
    );
    expect(indexes).toHaveLength(8);
  });
});
