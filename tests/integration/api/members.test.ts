import { beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { agencyMembers, invites, projectMembers, users } from "@/db/schema";
import { createInvite, findPendingInvite } from "@/lib/data/invites";
import { isMailConfigured, sendMail } from "@/lib/mail";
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

beforeEach(() => {
  vi.mocked(isMailConfigured).mockReturnValue(false);
});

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

  it("adds an existing account right away", async () => {
    const ws = await createWorkspace();
    const existing = await createUser({ email: "existing@x.test" });
    const response = await addAgencyMember(
      jsonRequest("/x", { method: "POST", cookie: await cookieFor(ws.owner), body: { email: " Existing@X.test ", role: "member" } }),
      agencyParams(ws),
    );
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ userId: existing.id, role: "member", invited: false });
    expect(vi.mocked(sendMail)).not.toHaveBeenCalled();
  });

  it("creates no account and no invite for an unknown email while outbound email is not set up", async () => {
    const ws = await createWorkspace();
    const response = await addAgencyMember(
      jsonRequest("/x", { method: "POST", cookie: await cookieFor(ws.owner), body: { email: "nobody@x.test", role: "member" } }),
      agencyParams(ws),
    );
    expect(response.status).toBe(403);
    expect((await response.json()).error).toContain("email is not set up");
    expect(await db.select().from(users).where(eq(users.email, "nobody@x.test"))).toEqual([]);
    expect(await db.select().from(invites)).toEqual([]);
    expect(vi.mocked(sendMail)).not.toHaveBeenCalled();
  });

  it("refuses a name or password chosen for somebody else", async () => {
    const ws = await createWorkspace();
    vi.mocked(isMailConfigured).mockReturnValue(true);
    const claimed = await createUser({ email: "newhire@x.test" });
    const post = async (email: string) =>
      addAgencyMember(
        jsonRequest("/x", {
          method: "POST",
          cookie: await cookieFor(ws.owner),
          body: { email, role: "member", name: "New Hire", password: "chosen-by-owner" },
        }),
        agencyParams(ws),
      );
    expect((await post("newhire@x.test")).status).toBe(400);
    expect((await post("fresh@x.test")).status).toBe(400);
    expect(await db.select().from(agencyMembers).where(eq(agencyMembers.userId, claimed.id))).toEqual([]);
    expect(await db.select().from(users).where(eq(users.email, "fresh@x.test"))).toEqual([]);
    expect(await db.select().from(invites)).toEqual([]);
  });

  it("emails an invite link to an unknown address and creates no account", async () => {
    const ws = await createWorkspace();
    vi.mocked(isMailConfigured).mockReturnValue(true);
    const response = await addAgencyMember(
      jsonRequest("/x", { method: "POST", cookie: await cookieFor(ws.owner), body: { email: "Carol@X.test", role: "owner" } }),
      agencyParams(ws),
    );
    expect(response.status).toBe(202);
    expect(await response.json()).toMatchObject({ invited: true, email: "carol@x.test" });
    expect(await db.select().from(users).where(eq(users.email, "carol@x.test"))).toEqual([]);

    const [invite] = await db.select().from(invites);
    expect(invite).toMatchObject({
      email: "carol@x.test",
      agencyId: ws.agency.id,
      projectId: null,
      role: "owner",
      invitedBy: ws.owner.id,
      acceptedAt: null,
    });
    expect(invite.expiresAt.getTime()).toBeGreaterThan(Date.now() + 6 * 24 * 60 * 60 * 1000);

    const [message] = vi.mocked(sendMail).mock.calls[0];
    expect(message.to).toBe("carol@x.test");
    expect(message.subject).toContain(ws.agency.name);
    const token = /^https:\/\/app\.test\/invite\/([\w-]+)$/m.exec(message.text)?.[1];
    expect(token).toBeTruthy();
    expect(invite.tokenHash).not.toBe(token);
    expect(await findPendingInvite(token!)).toMatchObject({ email: "carol@x.test", agencyName: ws.agency.name });
    expect(message.text).not.toContain(invite.tokenHash);
  });

  it("builds the invite link from configuration, never from the host that the request names", async () => {
    const ws = await createWorkspace();
    vi.mocked(isMailConfigured).mockReturnValue(true);
    const request = new Request("https://evil.test/api/x", {
      method: "POST",
      headers: {
        cookie: await cookieFor(ws.owner),
        "content-type": "application/json",
        host: "evil.test",
        "x-forwarded-host": "evil.test",
      },
      body: JSON.stringify({ email: "carol@x.test", role: "member" }),
    });
    expect((await addAgencyMember(request, agencyParams(ws))).status).toBe(202);
    const [message] = vi.mocked(sendMail).mock.calls[0];
    expect(message.text).toContain("https://app.test/invite/");
    expect(message.text).not.toContain("evil.test");
  });

  it("replaces an earlier invite for the same address, so only the newest link works", async () => {
    const ws = await createWorkspace();
    vi.mocked(isMailConfigured).mockReturnValue(true);
    const post = async () =>
      addAgencyMember(
        jsonRequest("/x", { method: "POST", cookie: await cookieFor(ws.owner), body: { email: "carol@x.test", role: "member" } }),
        agencyParams(ws),
      );
    await post();
    const [first] = await db.select().from(invites);
    await post();
    const stored = await db.select().from(invites);
    expect(stored).toHaveLength(1);
    expect(stored[0].tokenHash).not.toBe(first.tokenHash);
  });

  it("keeps the earlier link working when a newer invite cannot be sent", async () => {
    const ws = await createWorkspace();
    vi.mocked(isMailConfigured).mockReturnValue(true);
    const post = async () =>
      addAgencyMember(
        jsonRequest("/x", { method: "POST", cookie: await cookieFor(ws.owner), body: { email: "carol@x.test", role: "member" } }),
        agencyParams(ws),
      );
    await post();
    const [first] = await db.select().from(invites);
    vi.mocked(sendMail).mockRejectedValueOnce(new Error("provider down"));
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await post()).status).toBe(502);
    expect((await db.select().from(invites)).map((row) => row.tokenHash)).toEqual([first.tokenHash]);
    logged.mockRestore();
  });

  it("uses up a pending invite when the person is added directly after getting an account", async () => {
    const ws = await createWorkspace();
    const { token } = await createInvite({ email: "carol@x.test", agencyId: ws.agency.id, projectId: null, role: "owner", invitedBy: ws.owner.id });
    const projectInvite = await createInvite({ email: "carol@x.test", agencyId: ws.agency.id, projectId: ws.project.id, role: "client", invitedBy: ws.owner.id });
    await createUser({ email: "carol@x.test" });
    const response = await addAgencyMember(
      jsonRequest("/x", { method: "POST", cookie: await cookieFor(ws.owner), body: { email: "carol@x.test", role: "member" } }),
      agencyParams(ws),
    );
    expect(response.status).toBe(201);
    expect(await findPendingInvite(token)).toBeNull();
    expect(await findPendingInvite(projectInvite.token)).not.toBeNull();
  });

  it("saves nothing when the invite email cannot be sent", async () => {
    const ws = await createWorkspace();
    vi.mocked(isMailConfigured).mockReturnValue(true);
    vi.mocked(sendMail).mockRejectedValueOnce(new Error("provider down"));
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await addAgencyMember(
      jsonRequest("/x", { method: "POST", cookie: await cookieFor(ws.owner), body: { email: "carol@x.test", role: "member" } }),
      agencyParams(ws),
    );
    expect(response.status).toBe(502);
    expect(await db.select().from(invites)).toEqual([]);
    logged.mockRestore();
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

  it("cancels pending invites to a person's address when that person is removed", async () => {
    const ws = await createWorkspace();
    const other = await createWorkspace();
    const invite = (agencyId: string, projectId: string | null, invitedBy: string) =>
      createInvite({ email: ws.member.email, agencyId, projectId, role: projectId ? "client" : "owner", invitedBy });
    const toAgency = await invite(ws.agency.id, null, ws.owner.id);
    const toProject = await invite(ws.agency.id, ws.project.id, ws.owner.id);
    const elsewhere = await invite(other.agency.id, null, other.owner.id);

    const cookie = await cookieFor(ws.owner);
    expect((await removeProjectMember(jsonRequest("/x", { method: "DELETE", cookie }), projectParams(ws, ws.member.id))).status).toBe(200);
    const afterProject = (await db.select().from(invites)).map((row) => row.id).sort();
    expect(afterProject).toEqual([toAgency.invite.id, elsewhere.invite.id].sort());
    expect(afterProject).not.toContain(toProject.invite.id);

    expect((await removeAgencyMember(jsonRequest("/x", { method: "DELETE", cookie }), agencyParams(ws, ws.member.id))).status).toBe(200);
    expect((await db.select().from(invites)).map((row) => row.id)).toEqual([elsewhere.invite.id]);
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

  it("lets owners and managers add or invite people, but not contributors or clients", async () => {
    const ws = await createWorkspace();
    vi.mocked(isMailConfigured).mockReturnValue(true);
    const manager = await createUser({ name: "Mgr" });
    await db.insert(projectMembers).values({ projectId: ws.project.id, userId: manager.id, role: "manager" });
    const post = async (user: typeof ws.owner, body: unknown) =>
      addProjectMember(jsonRequest("/x", { method: "POST", cookie: await cookieFor(user), body }), projectParams(ws));

    const byManager = await post(manager, { email: "dave@x.test", role: "client" });
    expect(byManager.status).toBe(202);
    const [invite] = await db.select().from(invites);
    expect(invite).toMatchObject({
      email: "dave@x.test",
      agencyId: ws.agency.id,
      projectId: ws.project.id,
      role: "client",
      invitedBy: manager.id,
    });
    expect(await db.select().from(users).where(eq(users.email, "dave@x.test"))).toEqual([]);

    const existing = await post(ws.owner, { email: ws.outsider.email, role: "contributor" });
    expect(existing.status).toBe(201);
    expect(await existing.json()).toEqual({ userId: ws.outsider.id, role: "contributor", invited: false });
    expect((await post(ws.member, { email: "e@x.test", role: "client" })).status).toBe(403);
    expect((await post(ws.client, { email: "f@x.test", role: "client" })).status).toBe(403);
    expect((await post(ws.owner, { email: ws.outsider.email, role: "client" })).status).toBe(409);
    expect((await post(ws.owner, { email: "g@x.test", role: "client", password: "12345678" })).status).toBe(400);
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
