import { beforeEach, describe, expect, it } from "vitest";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  agencies,
  agencyMembers,
  apiKeys,
  conversations,
  projectMembers,
  projects,
  tasks,
  users,
} from "@/db/schema";
import { assertSafeToWipe, FIXTURE_API_KEY, FIXTURE_USERS, seedFixtures, type SeededFixtures } from "@/db/fixtures";
import { hashApiKey } from "@/lib/api-keys";
import { verifyPassword } from "@/lib/password";
import { pgErrorCode } from "@/lib/http";

async function countRows(table: typeof agencies | typeof users | typeof projects | typeof tasks) {
  const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(table);
  return row.n;
}

describe("seedFixtures", () => {
  let seeded: SeededFixtures;

  beforeEach(async () => {
    seeded = await seedFixtures(db);
  });

  it("seeds two agencies, four users, three projects and sixteen tasks", async () => {
    expect(await countRows(agencies)).toBe(2);
    expect(await countRows(users)).toBe(4);
    expect(await countRows(projects)).toBe(3);
    expect(await countRows(tasks)).toBe(16);
  });

  it("returns handles that point at the seeded rows", async () => {
    const [acme] = await db.select().from(agencies).where(eq(agencies.slug, "acme"));
    expect(seeded.agencies.acme.id).toBe(acme.id);
    const [owner] = await db.select().from(users).where(eq(users.email, FIXTURE_USERS.owner.email));
    expect(seeded.users.owner.id).toBe(owner.id);
    expect(owner.lastActiveAgencyId).toBe(acme.id);
  });

  it("lets every fixture user log in with their documented password", async () => {
    for (const fixture of Object.values(FIXTURE_USERS)) {
      const [row] = await db.select().from(users).where(eq(users.email, fixture.email));
      expect(await verifyPassword(row.password, fixture.password), fixture.email).toBe(true);
    }
  });

  it("makes the owner an owner of both agencies and Jane a member of Acme only", async () => {
    const memberships = await db
      .select({ agencyId: agencyMembers.agencyId, userId: agencyMembers.userId, role: agencyMembers.role })
      .from(agencyMembers);
    expect(memberships).toEqual(
      expect.arrayContaining([
        { agencyId: seeded.agencies.acme.id, userId: seeded.users.owner.id, role: "owner" },
        { agencyId: seeded.agencies.pixel.id, userId: seeded.users.owner.id, role: "owner" },
        { agencyId: seeded.agencies.acme.id, userId: seeded.users.member.id, role: "member" },
      ]),
    );
    expect(memberships).toHaveLength(3);
  });

  it("puts Alice on Website Redesign and Brand Identity as a client and Bob on Mobile App", async () => {
    const alice = await db
      .select({ projectId: projectMembers.projectId, role: projectMembers.role })
      .from(projectMembers)
      .where(eq(projectMembers.userId, seeded.users.alice.id));
    expect(alice).toEqual(
      expect.arrayContaining([
        { projectId: seeded.projects.websiteRedesign.id, role: "client" },
        { projectId: seeded.projects.brandIdentity.id, role: "client" },
      ]),
    );
    expect(alice).toHaveLength(2);

    const bob = await db
      .select({ projectId: projectMembers.projectId, role: projectMembers.role })
      .from(projectMembers)
      .where(eq(projectMembers.userId, seeded.users.bob.id));
    expect(bob).toEqual([{ projectId: seeded.projects.mobileApp.id, role: "client" }]);
  });

  it("stores the fixture API key hashed and scoped to Acme", async () => {
    const [key] = await db
      .select()
      .from(apiKeys)
      .where(eq(apiKeys.keyHash, await hashApiKey(FIXTURE_API_KEY)));
    expect(key).toBeDefined();
    expect(key.agencyId).toBe(seeded.agencies.acme.id);
    expect(key.userId).toBe(seeded.users.owner.id);
    expect(FIXTURE_API_KEY.startsWith(key.keyPrefix)).toBe(true);
  });

  it("seeds one Acme conversation for the owner with its messages", async () => {
    const rows = await db
      .select()
      .from(conversations)
      .where(
        and(
          eq(conversations.agencyId, seeded.agencies.acme.id),
          eq(conversations.userId, seeded.users.owner.id),
        ),
      );
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe(seeded.conversationId);
  });

  it("rejects a second agency with the same slug", async () => {
    await expect(
      db.insert(agencies).values({ name: "Acme Again", slug: "acme" }),
    ).rejects.toSatisfy((err: unknown) => pgErrorCode(err) === "23505");
  });

  it("scopes project slugs per agency", async () => {
    await expect(
      db.insert(projects).values({
        agencyId: seeded.agencies.acme.id,
        name: "Duplicate",
        slug: "website-redesign",
      }),
    ).rejects.toSatisfy((err: unknown) => pgErrorCode(err) === "23505");

    const [inPixel] = await db
      .insert(projects)
      .values({ agencyId: seeded.agencies.pixel.id, name: "Same slug", slug: "website-redesign" })
      .returning();
    expect(inPixel.slug).toBe("website-redesign");
  });

  it("rejects enum values outside the CHECK constraints", async () => {
    await expect(
      db.insert(tasks).values({
        projectId: seeded.projects.websiteRedesign.id,
        title: "Bad status",
        status: "bogus" as never,
        createdBy: seeded.users.owner.id,
      }),
    ).rejects.toSatisfy((err: unknown) => pgErrorCode(err) === "23514");

    await expect(
      db.insert(agencyMembers).values({
        agencyId: seeded.agencies.acme.id,
        userId: seeded.users.bob.id,
        role: "superuser" as never,
      }),
    ).rejects.toSatisfy((err: unknown) => pgErrorCode(err) === "23514");
  });
});

describe("assertSafeToWipe", () => {
  const host = "ep-real.neon.example";

  it("allows wiping an empty database and one that holds only seeded accounts", async () => {
    await expect(assertSafeToWipe(db, { databaseHost: host })).resolves.toBeUndefined();
    await seedFixtures(db);
    await expect(assertSafeToWipe(db, { databaseHost: host })).resolves.toBeUndefined();
  });

  it("refuses to wipe a database with other accounts unless its host is named", async () => {
    await db.insert(users).values({ name: "Real Person", email: "real@customer.example", password: "h" });
    await expect(assertSafeToWipe(db, { databaseHost: host })).rejects.toThrow(/1 account[\s\S]*--wipe=ep-real\.neon\.example/);
    await expect(assertSafeToWipe(db, { databaseHost: host, confirmedHost: "another-host" })).rejects.toThrow();
    await expect(assertSafeToWipe(db, { databaseHost: host, confirmedHost: host })).resolves.toBeUndefined();
  });
});
