import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { apiKeys, users } from "@/db/schema";
import { createApiKey, findApiKey, listApiKeys, revokeApiKey } from "@/lib/data/api-keys";
import { createAgency, createWorkspace } from "../../helpers/factories";

describe("api keys", () => {
  it("creates a key scoped to the agency and user, returning the raw secret once", async () => {
    const { agency, owner } = await createWorkspace();
    const { key, raw } = await createApiKey(agency.id, owner.id, { name: "CI" });
    expect(raw.startsWith("sk_live_")).toBe(true);
    expect(key).toMatchObject({ name: "CI", keyPrefix: raw.slice(0, 16), expiresAt: null });
    expect(key).not.toHaveProperty("keyHash");

    const list = await listApiKeys(agency.id, owner.id);
    expect(list.map((k) => k.id)).toEqual([key.id]);
    expect(list[0]).not.toHaveProperty("keyHash");
  });

  it("lists only the caller's keys in that agency", async () => {
    const { agency, owner, member } = await createWorkspace();
    const other = await createAgency();
    await createApiKey(agency.id, owner.id, { name: "mine" });
    await createApiKey(agency.id, member.id, { name: "theirs" });
    await createApiKey(other.id, owner.id, { name: "elsewhere" });
    expect((await listApiKeys(agency.id, owner.id)).map((k) => k.name)).toEqual(["mine"]);
  });

  it("resolves a raw key to its owner and agency and records last use", async () => {
    const { agency, owner } = await createWorkspace();
    const { key, raw } = await createApiKey(agency.id, owner.id, { name: "CI" });
    expect(await findApiKey(raw)).toEqual({ keyId: key.id, userId: owner.id, agencyId: agency.id });
    const [row] = await db.select().from(apiKeys).where(eq(apiKeys.id, key.id));
    expect(row.lastUsedAt).toBeInstanceOf(Date);
    expect(await findApiKey("sk_live_nope")).toBeNull();
  });

  it("rejects expired keys and keys of deactivated users", async () => {
    const { agency, owner, member } = await createWorkspace();
    const expired = await createApiKey(agency.id, owner.id, { name: "old", expiresAt: "2000-01-01T00:00:00.000Z" });
    expect(await findApiKey(expired.raw)).toBeNull();

    const gone = await createApiKey(agency.id, member.id, { name: "gone" });
    await db.update(users).set({ isDeleted: true }).where(eq(users.id, member.id));
    expect(await findApiKey(gone.raw)).toBeNull();
  });

  it("revokes only the caller's own keys", async () => {
    const { agency, owner, member } = await createWorkspace();
    const { key } = await createApiKey(agency.id, owner.id, { name: "CI" });
    expect(await revokeApiKey(agency.id, member.id, key.id)).toBe(false);
    expect(await revokeApiKey(agency.id, owner.id, key.id)).toBe(true);
    expect(await revokeApiKey(agency.id, owner.id, key.id)).toBe(false);
  });
});
