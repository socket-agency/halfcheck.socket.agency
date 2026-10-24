import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import {
  resolveAgencyAccess,
  resolveAgencyWideRole,
  resolveMembershipInAgency,
  resolveProjectAccess,
} from "@/lib/data/access";
import { addProjectMember, createProject, createUser, createWorkspace } from "../../helpers/factories";

describe("resolveAgencyAccess", () => {
  it("gives agency staff their agency role", async () => {
    const { agency, owner, member } = await createWorkspace();
    const asOwner = await resolveAgencyAccess(owner.id, agency.slug);
    expect(asOwner?.agencyRole).toBe("owner");
    expect(asOwner?.agency.id).toBe(agency.id);
    expect(asOwner?.agency).not.toHaveProperty("anthropicApiKey");
    expect((await resolveAgencyAccess(member.id, agency.slug))?.agencyRole).toBe("member");
  });

  it("lets a project client into the agency without an agency role", async () => {
    const { agency, client } = await createWorkspace();
    const access = await resolveAgencyAccess(client.id, agency.slug);
    expect(access).not.toBeNull();
    expect(access?.agencyRole).toBeNull();
  });

  it("is null for outsiders, unknown slugs and deleted users", async () => {
    const { agency, owner, outsider } = await createWorkspace();
    expect(await resolveAgencyAccess(outsider.id, agency.slug)).toBeNull();
    expect(await resolveAgencyAccess(owner.id, "nope")).toBeNull();
    await db.update(users).set({ isDeleted: true }).where(eq(users.id, owner.id));
    expect(await resolveAgencyAccess(owner.id, agency.slug)).toBeNull();
  });
});

describe("resolveProjectAccess", () => {
  it("collapses agency and project roles into one effective role", async () => {
    const { agency, project, owner, member, client } = await createWorkspace();
    const asOwner = await resolveProjectAccess(owner.id, agency.slug, project.slug);
    expect(asOwner).toMatchObject({ agencyRole: "owner", projectRole: "manager", role: "owner" });
    expect(asOwner?.project.id).toBe(project.id);

    // Member is a contributor on the project; agency membership is the floor.
    expect((await resolveProjectAccess(member.id, agency.slug, project.slug))?.role).toBe("member");
    expect((await resolveProjectAccess(client.id, agency.slug, project.slug))?.role).toBe("client");
  });

  it("lets agency staff into projects they are not members of", async () => {
    const { agency, member } = await createWorkspace();
    const other = await createProject(agency.id);
    const access = await resolveProjectAccess(member.id, agency.slug, other.slug);
    expect(access).toMatchObject({ agencyRole: "member", projectRole: null, role: "member" });
  });

  it("is null for clients of a different project and for outsiders", async () => {
    const { agency, client, outsider } = await createWorkspace();
    const other = await createProject(agency.id);
    expect(await resolveProjectAccess(client.id, agency.slug, other.slug)).toBeNull();
    expect(await resolveProjectAccess(outsider.id, agency.slug, other.slug)).toBeNull();
  });

  it("does not resolve a project slug through the wrong agency", async () => {
    const { agency, project } = await createWorkspace();
    const other = await createWorkspace();
    await addProjectMember(project.id, other.owner.id, "manager");
    expect(await resolveProjectAccess(other.owner.id, other.agency.slug, project.slug)).toBeNull();
    expect(await resolveProjectAccess(other.owner.id, agency.slug, project.slug)).not.toBeNull();
  });
});

describe("resolveMembershipInAgency", () => {
  it("returns the agency role and every project role the user holds there", async () => {
    const { agency, project, client } = await createWorkspace();
    const second = await createProject(agency.id);
    await addProjectMember(second.id, client.id, "contributor");
    const elsewhere = await createProject((await createWorkspace()).agency.id);
    await addProjectMember(elsewhere.id, client.id, "manager");

    const membership = await resolveMembershipInAgency(client.id, agency.id);
    expect(membership.agencyRole).toBeNull();
    expect(membership.projectRoles).toEqual({ [project.id]: "client", [second.id]: "contributor" });
  });

  it("is empty for a user with nothing in the agency", async () => {
    const { agency } = await createWorkspace();
    const stranger = await createUser();
    expect(await resolveMembershipInAgency(stranger.id, agency.id)).toEqual({
      agencyRole: null,
      projectRoles: {},
    });
  });
});

describe("resolveAgencyWideRole", () => {
  it("collapses every membership in the agency into one role", async () => {
    const ws = await createWorkspace();
    const second = await createProject(ws.agency.id);
    await addProjectMember(second.id, ws.client.id, "contributor");
    expect(await resolveAgencyWideRole(ws.owner.id, ws.agency.id)).toBe("owner");
    expect(await resolveAgencyWideRole(ws.member.id, ws.agency.id)).toBe("member");
    expect(await resolveAgencyWideRole(ws.client.id, ws.agency.id)).toBe("contributor");
    expect(await resolveAgencyWideRole(ws.outsider.id, ws.agency.id)).toBeNull();
  });
});
