import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { agencies, agencyMembers, projectMembers, users } from "@/db/schema";
import {
  createAgencyWithOwner,
  getAgencyById,
  getAgencyBySlug,
  listAccessibleAgencies,
  resolveLandingPath,
  setLastActiveAgency,
  updateAgency,
} from "@/lib/data/agencies";
import { DataError } from "@/lib/data/errors";
import { addAgencyMember, createAgency, createUser, createWorkspace } from "../../helpers/factories";

describe("listAccessibleAgencies", () => {
  it("lists agencies reachable through agency or project membership, sorted by name", async () => {
    const ws = await createWorkspace();
    const zed = await createAgency({ name: "Zed", slug: "zed" });
    await addAgencyMember(zed.id, ws.client.id, "member");
    await createAgency({ name: "Unrelated", slug: "unrelated" });

    const list = await listAccessibleAgencies(ws.client.id);
    expect(list.map((a) => [a.slug, a.agencyRole])).toEqual([
      [ws.agency.slug, null],
      ["zed", "member"],
    ]);
    expect(list[0]).not.toHaveProperty("anthropicApiKey");
  });

  it("is empty for a user without memberships", async () => {
    const stranger = await createUser();
    expect(await listAccessibleAgencies(stranger.id)).toEqual([]);
  });
});

describe("createAgencyWithOwner", () => {
  it("creates the agency and makes the creator its owner in one step", async () => {
    const user = await createUser();
    const agency = await createAgencyWithOwner({ name: "Acme", slug: "acme" }, user.id);
    expect(agency).toMatchObject({ name: "Acme", slug: "acme", allowClientApiKeys: true });
    expect(agency).not.toHaveProperty("anthropicApiKey");
    const members = await db.select().from(agencyMembers).where(eq(agencyMembers.agencyId, agency.id));
    expect(members).toEqual([expect.objectContaining({ userId: user.id, role: "owner" })]);
  });

  it("rejects a taken slug with a conflict error and leaves no half-written rows", async () => {
    const user = await createUser();
    await createAgency({ slug: "acme" });
    await expect(createAgencyWithOwner({ name: "Acme 2", slug: "acme" }, user.id)).rejects.toMatchObject({
      code: "conflict",
    });
    expect(await db.select().from(agencyMembers)).toEqual([]);
    expect(await db.select().from(agencies)).toHaveLength(1);
  });

  it("surfaces conflicts as DataError instances", async () => {
    const user = await createUser();
    await createAgency({ slug: "acme" });
    await expect(createAgencyWithOwner({ name: "x", slug: "acme" }, user.id)).rejects.toBeInstanceOf(
      DataError,
    );
  });
});

describe("getAgencyBySlug / updateAgency", () => {
  it("reads and updates the public agency fields", async () => {
    const agency = await createAgency({ slug: "acme" });
    expect((await getAgencyBySlug("acme"))?.id).toBe(agency.id);
    expect(await getAgencyBySlug("missing")).toBeNull();

    const updated = await updateAgency(agency.id, { name: "Acme Inc", allowClientApiKeys: false });
    expect(updated).toMatchObject({ name: "Acme Inc", allowClientApiKeys: false, slug: "acme" });
    expect(updated).not.toHaveProperty("anthropicApiKey");
  });
});

describe("resolveLandingPath", () => {
  it("sends users with no agency to the picker and single-agency users straight in", async () => {
    const stranger = await createUser();
    expect(await resolveLandingPath(stranger.id)).toBe("/agencies");

    const ws = await createWorkspace();
    expect(await resolveLandingPath(ws.member.id)).toBe(`/${ws.agency.slug}`);
  });

  it("uses the last active agency when it is still accessible, else the picker", async () => {
    const ws = await createWorkspace();
    const second = await createAgency({ slug: "second" });
    await addAgencyMember(second.id, ws.owner.id, "owner");

    expect(await resolveLandingPath(ws.owner.id)).toBe("/agencies");

    await setLastActiveAgency(ws.owner.id, second.id);
    expect(await resolveLandingPath(ws.owner.id)).toBe("/second");
    const [row] = await db.select().from(users).where(eq(users.id, ws.owner.id));
    expect(row.lastActiveAgencyId).toBe(second.id);

    await db.delete(agencyMembers).where(eq(agencyMembers.agencyId, second.id));
    await db.delete(projectMembers);
    expect(await resolveLandingPath(ws.owner.id)).toBe(`/${ws.agency.slug}`);
  });
});

describe("updateAgency with nothing to change", () => {
  it("returns the agency unchanged instead of failing", async () => {
    const agency = await createAgency({ slug: "acme" });
    expect(await updateAgency(agency.id, {})).toMatchObject({ id: agency.id, name: agency.name });
    expect(await updateAgency("00000000-0000-4000-a000-000000000000", {})).toBeNull();
  });
});

describe("getAgencyById", () => {
  it("returns the agency without its secrets, or null", async () => {
    const ws = await createWorkspace();
    const agency = await getAgencyById(ws.agency.id);
    expect(agency).toMatchObject({ id: ws.agency.id, slug: ws.agency.slug });
    expect(agency).not.toHaveProperty("anthropicApiKey");
    expect(await getAgencyById("00000000-0000-4000-a000-000000000000")).toBeNull();
  });
});
