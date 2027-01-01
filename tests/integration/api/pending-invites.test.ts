import { describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { agencyMembers, invites, projectMembers } from "@/db/schema";
import { createInvite, findPendingInvite, listPendingInvites } from "@/lib/data/invites";
import { formatInviteExpiry } from "@/lib/invite-rows";
import { DELETE as cancelAgencyInvite } from "@/app/api/[agencySlug]/members/invites/[inviteId]/route";
import { DELETE as cancelProjectInvite } from "@/app/api/[agencySlug]/[projectSlug]/members/invites/[inviteId]/route";
import { addProjectMember, createProject, createUser, createWorkspace } from "../../helpers/factories";
import { jsonRequest } from "../../helpers/request";
import { cookieFor } from "../../helpers/session";

type Workspace = Awaited<ReturnType<typeof createWorkspace>>;
type Account = Awaited<ReturnType<typeof createUser>>;

const toAgency = (ws: Workspace, email: string, invitedBy = ws.owner.id) =>
  createInvite({ email, agencyId: ws.agency.id, projectId: null, role: "member", invitedBy });
const toProject = (ws: Workspace, email: string, invitedBy = ws.owner.id, projectId = ws.project.id) =>
  createInvite({ email, agencyId: ws.agency.id, projectId, role: "client", invitedBy });

const cancelInAgency = async (ws: Workspace, as: Account, inviteId: string) =>
  cancelAgencyInvite(jsonRequest("/x", { method: "DELETE", cookie: await cookieFor(as) }), {
    params: Promise.resolve({ agencySlug: ws.agency.slug, inviteId }),
  });
const cancelInProject = async (ws: Workspace, as: Account, inviteId: string) =>
  cancelProjectInvite(jsonRequest("/x", { method: "DELETE", cookie: await cookieFor(as) }), {
    params: Promise.resolve({ agencySlug: ws.agency.slug, projectSlug: ws.project.slug, inviteId }),
  });

describe("listing pending invites", () => {
  it("lists the unused links of one place, newest first, with who sent each", async () => {
    const ws = await createWorkspace();
    const other = await createWorkspace();
    const first = await toAgency(ws, "anna@x.test");
    await db.update(invites).set({ createdAt: new Date(Date.now() - 60_000) }).where(eq(invites.id, first.invite.id));
    const second = await toAgency(ws, "bert@x.test");
    const inProject = await toProject(ws, "cleo@x.test");
    await toAgency(other, "dora@x.test");

    expect(await listPendingInvites({ agencyId: ws.agency.id, projectId: null })).toEqual([
      { id: second.invite.id, email: "bert@x.test", role: "member", inviterName: "Owner", expiresAt: second.invite.expiresAt },
      { id: first.invite.id, email: "anna@x.test", role: "member", inviterName: "Owner", expiresAt: first.invite.expiresAt },
    ]);
    expect((await listPendingInvites({ agencyId: ws.agency.id, projectId: ws.project.id })).map((row) => row.id)).toEqual([
      inProject.invite.id,
    ]);
  });

  it("leaves out links that were used, have expired, or whose sender can no longer add people", async () => {
    const ws = await createWorkspace();
    const used = await toAgency(ws, "used@x.test");
    const expired = await toAgency(ws, "expired@x.test");
    const orphaned = await toAgency(ws, "orphaned@x.test", ws.member.id);
    const live = await toAgency(ws, "live@x.test");
    await db.update(invites).set({ acceptedAt: new Date() }).where(eq(invites.id, used.invite.id));
    await db.update(invites).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(invites.id, expired.invite.id));

    const listed = await listPendingInvites({ agencyId: ws.agency.id, projectId: null });
    expect(listed.map((row) => row.email)).toEqual(["live@x.test"]);
    expect(listed.map((row) => row.id)).not.toContain(orphaned.invite.id);
    expect(live.invite.id).toBe(listed[0].id);
  });

  it("leaves out an address that has an account by now, whether live or deactivated", async () => {
    const ws = await createWorkspace();
    await toAgency(ws, "waiting@x.test");
    await toAgency(ws, "joined@x.test");
    await toAgency(ws, "gone@x.test");
    await createUser({ email: "joined@x.test" });
    await createUser({ email: "gone@x.test", isDeleted: true });

    const listed = await listPendingInvites({ agencyId: ws.agency.id, projectId: null });
    expect(listed.map((row) => row.email)).toEqual(["waiting@x.test"]);
  });

  it("looks up each sender's right once, however many invites they sent", async () => {
    const ws = await createWorkspace();
    const place = { agencyId: ws.agency.id, projectId: null };
    const select = vi.spyOn(db, "select");
    const queriesToList = async () => {
      select.mockClear();
      await listPendingInvites(place);
      return select.mock.calls.length;
    };
    await toAgency(ws, "anna@x.test");
    const forOneInvite = await queriesToList();
    await toAgency(ws, "bert@x.test");
    await toAgency(ws, "cleo@x.test");
    expect(await queriesToList()).toBe(forOneInvite);
    select.mockRestore();
  });

  it("shows the expiry as a day and a month, the same on the server and in the browser", () => {
    expect(formatInviteExpiry(new Date("2027-01-03T23:30:00Z"))).toBe("3 Jan");
    expect(formatInviteExpiry(new Date("2026-12-31T00:10:00Z"))).toBe("31 Dec");
  });
});

describe("cancelling a pending invite", () => {
  it("lets an owner cancel an agency invite, after which its link is dead", async () => {
    const ws = await createWorkspace();
    const { invite, token } = await toAgency(ws, "carol@x.test");
    const kept = await toAgency(ws, "dave@x.test");

    const response = await cancelInAgency(ws, ws.owner, invite.id);
    expect(response.status).toBe(200);
    expect(await findPendingInvite(token)).toBeNull();
    expect((await db.select().from(invites)).map((row) => row.id)).toEqual([kept.invite.id]);
    expect((await cancelInAgency(ws, ws.owner, invite.id)).status).toBe(404);
  });

  it("refuses agency staff who are not owners, clients and outsiders", async () => {
    const ws = await createWorkspace();
    const { invite } = await toAgency(ws, "carol@x.test");
    expect((await cancelInAgency(ws, ws.member, invite.id)).status).toBe(403);
    expect((await cancelInAgency(ws, ws.client, invite.id)).status).toBe(403);
    expect((await cancelInAgency(ws, ws.outsider, invite.id)).status).toBe(404);
    expect(await db.select().from(invites)).toHaveLength(1);
  });

  it("lets a project manager cancel an invite to that project only", async () => {
    const ws = await createWorkspace();
    const manager = await createUser({ name: "Mgr" });
    await addProjectMember(ws.project.id, manager.id, "manager");
    const elsewhere = await createProject(ws.agency.id);
    const here = await toProject(ws, "carol@x.test");
    const agencyWide = await toAgency(ws, "carol@x.test");
    const inOtherProject = await toProject(ws, "carol@x.test", ws.owner.id, elsewhere.id);

    expect((await cancelInProject(ws, manager, agencyWide.invite.id)).status).toBe(404);
    expect((await cancelInProject(ws, manager, inOtherProject.invite.id)).status).toBe(404);
    expect((await cancelInProject(ws, ws.member, here.invite.id)).status).toBe(403);
    expect((await cancelInProject(ws, manager, here.invite.id)).status).toBe(200);
    expect((await db.select().from(invites)).map((row) => row.id).sort()).toEqual(
      [agencyWide.invite.id, inOtherProject.invite.id].sort(),
    );
  });

  it("cannot reach an invite of another agency, a project invite through the agency route, or a used invite", async () => {
    const ws = await createWorkspace();
    const other = await createWorkspace();
    await db.insert(agencyMembers).values({ agencyId: other.agency.id, userId: ws.owner.id, role: "owner" });
    const foreign = await toAgency(other, "carol@x.test");
    const inProject = await toProject(ws, "carol@x.test");
    const used = await toAgency(ws, "used@x.test");
    await db.update(invites).set({ acceptedAt: new Date() }).where(eq(invites.id, used.invite.id));

    expect((await cancelInAgency(ws, ws.owner, foreign.invite.id)).status).toBe(404);
    expect((await cancelInAgency(ws, ws.owner, inProject.invite.id)).status).toBe(404);
    expect((await cancelInAgency(ws, ws.owner, used.invite.id)).status).toBe(404);
    expect((await cancelInAgency(ws, ws.owner, "not-an-id")).status).toBe(400);
    expect(await db.select().from(invites)).toHaveLength(3);
    expect(await db.select().from(projectMembers).where(eq(projectMembers.userId, ws.owner.id))).toHaveLength(1);
  });
});
