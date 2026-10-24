import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db, type Executor } from "@/db";
import { agencies, agencyMembers, users } from "@/db/schema";

// A data-layer function in the shape the rest of the app will use: tenant
// data first, optional executor last so callers can pass a transaction.
async function createAgencyWithOwner(
  input: { name: string; slug: string; ownerId: string },
  executor: Executor = db,
) {
  const [agency] = await executor
    .insert(agencies)
    .values({ name: input.name, slug: input.slug })
    .returning({ id: agencies.id });
  await executor
    .insert(agencyMembers)
    .values({ agencyId: agency.id, userId: input.ownerId, role: "owner" });
  return agency;
}

async function createUser(email: string) {
  const [user] = await db
    .insert(users)
    .values({ name: email, email, password: "x" })
    .returning({ id: users.id });
  return user;
}

describe("db.transaction", () => {
  it("commits every statement when the callback resolves", async () => {
    const owner = await createUser("owner@x.test");
    const agency = await db.transaction((tx) =>
      createAgencyWithOwner({ name: "Acme", slug: "acme", ownerId: owner.id }, tx),
    );

    const members = await db
      .select()
      .from(agencyMembers)
      .where(eq(agencyMembers.agencyId, agency.id));
    expect(members).toHaveLength(1);
  });

  it("rolls every statement back when the callback throws", async () => {
    const owner = await createUser("owner@x.test");

    await expect(
      db.transaction(async (tx) => {
        await createAgencyWithOwner({ name: "Acme", slug: "acme", ownerId: owner.id }, tx);
        throw new Error("abort");
      }),
    ).rejects.toThrow("abort");

    expect(await db.select().from(agencies)).toEqual([]);
    expect(await db.select().from(agencyMembers)).toEqual([]);
  });

  it("works with the plain database when no transaction is passed", async () => {
    const owner = await createUser("owner@x.test");
    const agency = await createAgencyWithOwner({ name: "Acme", slug: "acme", ownerId: owner.id });
    expect(await db.select().from(agencies).where(eq(agencies.id, agency.id))).toHaveLength(1);
  });
});
