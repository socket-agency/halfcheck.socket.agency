import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { agencyMembers, projectMembers, users } from "@/db/schema";
import { GET as listAgencyMembers, POST as addAgencyMember } from "@/app/api/[agencySlug]/members/route";
import { DELETE as removeAgencyMember, PATCH as patchAgencyMember } from "@/app/api/[agencySlug]/members/[userId]/route";
import { GET as listProjectPeople, POST as addProjectMember } from "@/app/api/[agencySlug]/[projectSlug]/members/route";
import { DELETE as removeProjectMember, PATCH as patchProjectMember } from "@/app/api/[agencySlug]/[projectSlug]/members/[userId]/route";
import { GET as listProjectTasks } from "@/app/api/[agencySlug]/[projectSlug]/tasks/route";
import { addProjectMember as addProjectMemberRow, createProject, createUser, createWorkspace } from "../../helpers/factories";
import { jsonRequest } from "../../helpers/request";
import { cookieFor } from "../../helpers/session";

type Workspace = Awaited<ReturnType<typeof createWorkspace>>;
const agencyParams = (ws: Workspace, userId?: string) => ({ params: Promise.resolve({ agencySlug: ws.agency.slug, userId: userId ?? "" }) });
const projectParams = (ws: Workspace, userId?: string) =>
  ({ params: Promise.resolve({ agencySlug: ws.agency.slug, projectSlug: ws.project.slug, userId: userId ?? "" }) });

describe("agency members API", () => {
  it("lists members for agency staff and hides them from clients", async () => {
    const ws = await createWorkspace();
    const response = await listAgencyMembers(jsonRequest("/x", { cookie: await cookieFor(ws.member) }), agencyParams(ws));
    expect(response.status).toBe(200);
    const { members } = await response.json();
    expect(members.map((m: { userId: string; role: string }) => [m.userId, m.role])).toEqual([[ws.member.id, "member"], [ws.owner.id, "owner"]]);
    expect(members[0]).not.toHaveProperty("password");
    expect((await listAgencyMembers(jsonRequest("/x", { cookie: await cookieFor(ws.client) }), agencyParams(ws))).status).toBe(403);
  });

  it("lets the owner add an existing account or create a new one atomically", async () => {
    const ws = await createWorkspace();
    const existing = await createUser({ email: "existing@x.test" });
    const post = async (body: unknown) =>
      addAgencyMember(jsonRequest("/x", { method: "POST", cookie: await cookieFor(ws.owner), body }), agencyParams(ws));

    const added = await post({ email: " Existing@X.test ", role: "member" });
    expect(added.status).toBe(201);
    expect(await added.json()).toEqual({ userId: existing.id, role: "member", created: false });

    const created = await post({ email: "carol@x.test", role: "owner", name: "Carol", password: "carol-secret" });
    expect(created.status).toBe(201);
    expect((await created.json()).created).toBe(true);
    expect((await post({ email: "nobody@x.test", role: "member" })).status).toBe(400);
    expect((await post({ email: "carol@x.test", role: "member" })).status).toBe(409);
    expect(await db.select().from(users).where(eq(users.email, "nobody@x.test"))).toEqual([]);
  });

  it("refuses to attach an existing account when the caller meant to create it with a password", async () => {
    const ws = await createWorkspace();
    const claimed = await createUser({ email: "newhire@x.test" });
    const response = await addAgencyMember(
      jsonRequest("/x", {
        method: "POST",
        cookie: await cookieFor(ws.owner),
        body: { email: "newhire@x.test", role: "member", name: "New Hire", password: "chosen-by-owner" },
      }),
      agencyParams(ws),
    );
    expect(response.status).toBe(409);
    expect((await response.json()).error).toContain("already exists");
    expect(await db.select().from(agencyMembers).where(eq(agencyMembers.userId, claimed.id))).toEqual([]);
  });

  it("refuses membership changes from non-owners", async () => {
    const ws = await createWorkspace();
    const body = { email: "x@x.test", role: "member", name: "X", password: "12345678" };
    expect((await addAgencyMember(jsonRequest("/x", { method: "POST", cookie: await cookieFor(ws.member), body }), agencyParams(ws))).status).toBe(403);
    expect((await addAgencyMember(jsonRequest("/x", { method: "POST", cookie: await cookieFor(ws.outsider), body }), agencyParams(ws))).status).toBe(404);
    expect((await patchAgencyMember(jsonRequest("/x", { method: "PATCH", cookie: await cookieFor(ws.member), body: { role: "owner" } }), agencyParams(ws, ws.member.id))).status).toBe(403);
    expect((await removeAgencyMember(jsonRequest("/x", { method: "DELETE", cookie: await cookieFor(ws.member) }), agencyParams(ws, ws.owner.id))).status).toBe(403);
  });

  it("changes roles and removes members, never leaving the agency ownerless", async () => {
    const ws = await createWorkspace();
    const cookie = await cookieFor(ws.owner);
    const demote = await patchAgencyMember(jsonRequest("/x", { method: "PATCH", cookie, body: { role: "member" } }), agencyParams(ws, ws.owner.id));
    expect(demote.status).toBe(409);
    expect((await removeAgencyMember(jsonRequest("/x", { method: "DELETE", cookie }), agencyParams(ws, ws.owner.id))).status).toBe(409);

    expect((await patchAgencyMember(jsonRequest("/x", { method: "PATCH", cookie, body: { role: "owner" } }), agencyParams(ws, ws.member.id))).status).toBe(200);
    expect((await removeAgencyMember(jsonRequest("/x", { method: "DELETE", cookie }), agencyParams(ws, ws.owner.id))).status).toBe(200);
    expect((await db.select().from(agencyMembers).where(eq(agencyMembers.agencyId, ws.agency.id))).map((m) => m.userId)).toEqual([ws.member.id]);
  });

  it("removing an agency member also removes them from every project of the agency", async () => {
    const ws = await createWorkspace();
    const other = await createProject(ws.agency.id);
    await addProjectMemberRow(other.id, ws.member.id, "manager");
    const cookie = await cookieFor(ws.owner);
    expect((await removeAgencyMember(jsonRequest("/x", { method: "DELETE", cookie }), agencyParams(ws, ws.member.id))).status).toBe(200);

    const remaining = await db.select().from(projectMembers).where(eq(projectMembers.userId, ws.member.id));
    expect(remaining).toEqual([]);
    expect((await listProjectTasks(jsonRequest("/x", { cookie: await cookieFor(ws.member) }), projectParams(ws))).status).toBe(404);
  });

  it("answers 404 for unknown members and 400 for malformed ids", async () => {
    const ws = await createWorkspace();
    const cookie = await cookieFor(ws.owner);
    expect((await patchAgencyMember(jsonRequest("/x", { method: "PATCH", cookie, body: { role: "owner" } }), agencyParams(ws, ws.outsider.id))).status).toBe(404);
    expect((await removeAgencyMember(jsonRequest("/x", { method: "DELETE", cookie }), agencyParams(ws, ws.outsider.id))).status).toBe(404);
    expect((await removeAgencyMember(jsonRequest("/x", { method: "DELETE", cookie }), agencyParams(ws, "nope"))).status).toBe(400);
  });
});

describe("project members API", () => {
  it("returns the user picker and the membership list to anyone on the project", async () => {
    const ws = await createWorkspace();
    const response = await listProjectPeople(jsonRequest("/x", { cookie: await cookieFor(ws.client) }), projectParams(ws));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.agencyTeam.map((p: { name: string }) => p.name)).toEqual(["Member", "Owner"]);
    expect(body.clients.map((p: { name: string }) => p.name)).toEqual(["Client"]);
    expect(body.members.map((m: { userId: string; role: string }) => [m.userId, m.role])).toEqual(
      expect.arrayContaining([[ws.owner.id, "manager"], [ws.member.id, "contributor"], [ws.client.id, "client"]]),
    );
    expect((await listProjectPeople(jsonRequest("/x", { cookie: await cookieFor(ws.outsider) }), projectParams(ws))).status).toBe(404);
  });

  it("lets owners and managers add people, but not contributors or clients", async () => {
    const ws = await createWorkspace();
    const manager = await createUser({ name: "Mgr" });
    await db.insert(projectMembers).values({ projectId: ws.project.id, userId: manager.id, role: "manager" });
    const post = async (user: typeof ws.owner, body: unknown) =>
      addProjectMember(jsonRequest("/x", { method: "POST", cookie: await cookieFor(user), body }), projectParams(ws));

    const byManager = await post(manager, { email: "dave@x.test", role: "client", name: "Dave", password: "dave-secret" });
    expect(byManager.status).toBe(201);
    expect((await byManager.json()).created).toBe(true);
    expect((await post(ws.owner, { email: ws.outsider.email, role: "contributor" })).status).toBe(201);
    expect((await post(ws.member, { email: "e@x.test", role: "client", name: "E", password: "12345678" })).status).toBe(403);
    expect((await post(ws.client, { email: "f@x.test", role: "client", name: "F", password: "12345678" })).status).toBe(403);
    expect((await post(ws.owner, { email: "dave@x.test", role: "client" })).status).toBe(409);
  });

  it("re-roles and removes project members for managers only", async () => {
    const ws = await createWorkspace();
    const cookie = await cookieFor(ws.owner);
    const patched = await patchProjectMember(jsonRequest("/x", { method: "PATCH", cookie, body: { role: "contributor" } }), projectParams(ws, ws.client.id));
    expect(patched.status).toBe(200);
    expect((await db.select().from(projectMembers).where(eq(projectMembers.userId, ws.client.id)))[0].role).toBe("contributor");

    expect((await removeProjectMember(jsonRequest("/x", { method: "DELETE", cookie: await cookieFor(ws.member) }), projectParams(ws, ws.client.id))).status).toBe(403);
    expect((await removeProjectMember(jsonRequest("/x", { method: "DELETE", cookie }), projectParams(ws, ws.client.id))).status).toBe(200);
    expect((await removeProjectMember(jsonRequest("/x", { method: "DELETE", cookie }), projectParams(ws, ws.client.id))).status).toBe(404);
    expect((await patchProjectMember(jsonRequest("/x", { method: "PATCH", cookie, body: { role: "client" } }), projectParams(ws, ws.outsider.id))).status).toBe(404);
  });
});
