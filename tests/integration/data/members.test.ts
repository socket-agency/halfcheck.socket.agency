import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { agencyMembers, users } from "@/db/schema";
import {
  addAgencyMember,
  addProjectMember,
  listAgencyMembers,
  listProjectMembers,
  listProjectPeople,
  removeAgencyMember,
  removeProjectMember,
  updateAgencyMemberRole,
  updateProjectMemberRole,
} from "@/lib/data/members";
import * as membersData from "@/lib/data/members";
import { verifyPassword } from "@/lib/password";
import {
  addProjectMember as addProjectMemberRow,
  createProject as createProjectFactory,
  createUser,
  createWorkspace,
} from "../../helpers/factories";

describe("agency members", () => {
  it("lists live members with their user details, sorted by name", async () => {
    const { agency, owner, member } = await createWorkspace();
    const gone = await createUser({ name: "Gone", isDeleted: true });
    await db.insert(agencyMembers).values({ agencyId: agency.id, userId: gone.id, role: "member" });

    const list = await listAgencyMembers(agency.id);
    expect(list.map((m) => [m.userId, m.role])).toEqual([
      [member.id, "member"],
      [owner.id, "owner"],
    ]);
    expect(list[0]).toMatchObject({ name: "Member", email: member.email });
    expect(list[0]).not.toHaveProperty("password");
  });

  it("adds an existing account by email without creating a user", async () => {
    const { agency } = await createWorkspace();
    const existing = await createUser({ email: "new@x.test" });
    const result = await addAgencyMember(agency.id, { email: "new@x.test", role: "member" });
    expect(result).toEqual({ userId: existing.id, role: "member", created: false });
    expect(await db.select().from(users)).toHaveLength(5);
  });

  it("creates the account when the email is unknown, hashing the password", async () => {
    const { agency } = await createWorkspace();
    const result = await addAgencyMember(agency.id, {
      email: "carol@x.test",
      role: "member",
      name: "Carol",
      password: "carol-secret",
    });
    expect(result.created).toBe(true);
    const [carol] = await db.select().from(users).where(eq(users.id, result.userId));
    expect(carol.name).toBe("Carol");
    expect(await verifyPassword(carol.password, "carol-secret")).toBe(true);
  });

  it("refuses to invent an account without name and password", async () => {
    const { agency } = await createWorkspace();
    await expect(addAgencyMember(agency.id, { email: "nobody@x.test", role: "member" })).rejects.toMatchObject({
      code: "invalid",
    });
  });

  it("rejects duplicates and deactivated accounts as conflicts", async () => {
    const { agency, member } = await createWorkspace();
    await expect(addAgencyMember(agency.id, { email: member.email, role: "member" })).rejects.toMatchObject({
      code: "conflict",
    });
    const gone = await createUser({ email: "gone@x.test", isDeleted: true });
    await expect(
      addAgencyMember(agency.id, { email: gone.email, role: "member", name: "G", password: "12345678" }),
    ).rejects.toMatchObject({ code: "conflict" });
  });

  it("never leaves an agency without an owner", async () => {
    const { agency, owner, member } = await createWorkspace();
    await expect(removeAgencyMember(agency.id, owner.id)).rejects.toMatchObject({ code: "conflict" });
    await expect(updateAgencyMemberRole(agency.id, owner.id, "member")).rejects.toMatchObject({
      code: "conflict",
    });

    await updateAgencyMemberRole(agency.id, member.id, "owner");
    expect(await removeAgencyMember(agency.id, owner.id)).toBe(true);
    expect((await listAgencyMembers(agency.id)).map((m) => m.userId)).toEqual([member.id]);
  });

  it("reports unknown members on remove and role change", async () => {
    const { agency, outsider } = await createWorkspace();
    expect(await removeAgencyMember(agency.id, outsider.id)).toBe(false);
    await expect(updateAgencyMemberRole(agency.id, outsider.id, "owner")).rejects.toMatchObject({
      code: "not_found",
    });
  });
});

describe("project members", () => {
  it("lists members and groups people into agency and client teams", async () => {
    const { agency, project, owner, member, client } = await createWorkspace();
    const freelancer = await createUser({ name: "Freelancer" });
    await addProjectMember(project.id, { email: freelancer.email, role: "contributor" });
    const staffNotOnProject = await createUser({ name: "Staff" });
    await addAgencyMember(agency.id, { email: staffNotOnProject.email, role: "member" });

    const members = await listProjectMembers(project.id);
    expect(members.map((m) => [m.userId, m.role])).toEqual(
      expect.arrayContaining([
        [owner.id, "manager"],
        [member.id, "contributor"],
        [client.id, "client"],
        [freelancer.id, "contributor"],
      ]),
    );

    const people = await listProjectPeople(project.id);
    expect(people.agencyTeam.map((p) => [p.name, p.role])).toEqual([
      ["Freelancer", "contributor"],
      ["Member", "member"],
      ["Owner", "owner"],
      ["Staff", "member"],
    ]);
    expect(people.clients.map((p) => [p.name, p.role])).toEqual([["Client", "client"]]);
    expect(people.clients[0]).not.toHaveProperty("password");
  });

  it("adds, re-roles and removes project members", async () => {
    const { project } = await createWorkspace();
    const result = await addProjectMember(project.id, {
      email: "dave@x.test",
      role: "client",
      name: "Dave",
      password: "dave-secret",
    });
    expect(result.created).toBe(true);
    await expect(addProjectMember(project.id, { email: "dave@x.test", role: "client" })).rejects.toMatchObject({
      code: "conflict",
    });

    await updateProjectMemberRole(project.id, result.userId, "contributor");
    expect((await listProjectMembers(project.id)).find((m) => m.userId === result.userId)?.role).toBe(
      "contributor",
    );
    expect(await removeProjectMember(project.id, result.userId)).toBe(true);
    expect(await removeProjectMember(project.id, result.userId)).toBe(false);
  });
});

describe("listAgencyPeople", () => {
  it("groups agency staff and every client across the agency's projects, once each", async () => {
    const { agency, project, owner, member, client } = await createWorkspace();
    const second = await createProjectFactory(agency.id, { name: "Second" });
    const sharedClient = await createUser({ name: "Shared client" });
    await addProjectMemberRow(project.id, sharedClient.id, "client");
    await addProjectMemberRow(second.id, sharedClient.id, "client");
    const gone = await createUser({ name: "Gone", isDeleted: true });
    await addProjectMemberRow(second.id, gone.id, "client");
    const elsewhere = await createWorkspace();

    const people = await membersData.listAgencyPeople(agency.id);
    expect(people.agencyTeam.map((p) => [p.name, p.role])).toEqual([
      [member.name, "member"],
      [owner.name, "owner"],
    ]);
    expect(people.clients.map((p) => [p.name, p.role])).toEqual([
      [client.name, "client"],
      [sharedClient.name, "client"],
    ]);
    expect(people.clients.map((p) => p.id)).not.toContain(elsewhere.client.id);
    expect(people.clients[0]).not.toHaveProperty("password");
  });
});

describe("listAgencyPeople with project-only teammates", () => {
  it("lists managers and contributors who belong to a single project among the agency team", async () => {
    const { agency, project } = await createWorkspace();
    const contributor = await createUser({ name: "Zed contributor" });
    const manager = await createUser({ name: "Zoe manager" });
    await addProjectMemberRow(project.id, contributor.id, "contributor");
    await addProjectMemberRow(project.id, manager.id, "manager");

    const people = await membersData.listAgencyPeople(agency.id);
    expect(people.agencyTeam.map((p) => [p.name, p.role])).toEqual(
      expect.arrayContaining([
        ["Zed contributor", "contributor"],
        ["Zoe manager", "manager"],
      ]),
    );
    expect(people.clients.map((p) => p.name)).not.toContain("Zed contributor");
  });
});

describe("listAgencyPeople limited to projects", () => {
  it("keeps all staff but only the clients of the given projects", async () => {
    const { agency, project, owner, member, client } = await createWorkspace();
    const second = await createProjectFactory(agency.id, { name: "Second" });
    const otherClient = await createUser({ name: "Other client" });
    await addProjectMemberRow(second.id, otherClient.id, "client");

    const people = await membersData.listAgencyPeople(agency.id, [project.id]);
    expect(people.agencyTeam.map((p) => p.name).sort()).toEqual([member.name, owner.name].sort());
    expect(people.clients.map((p) => p.name)).toEqual([client.name]);
  });
});
