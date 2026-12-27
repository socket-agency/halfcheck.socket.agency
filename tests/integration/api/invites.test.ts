import { describe, expect, it } from "vitest";
import { eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { agencyMembers, invites, projectMembers, users } from "@/db/schema";
import { POST as acceptInvite } from "@/app/api/invites/accept/route";
import { GET as me } from "@/app/api/auth/me/route";
import { createInvite, findPendingInvite } from "@/lib/data/invites";
import { verifyPassword } from "@/lib/password";
import { RESERVED_AGENCY_SLUGS } from "@/lib/slugs";
import { createUser, createWorkspace } from "../../helpers/factories";
import { jsonRequest } from "../../helpers/request";

type Workspace = Awaited<ReturnType<typeof createWorkspace>>;

const accept = (body: unknown) => acceptInvite(jsonRequest("/api/invites/accept", { method: "POST", body }));
const sessionCookie = (response: Response) => response.headers.get("set-cookie")?.split(";")[0] ?? null;
const agencyInvite = (ws: Workspace, email: string) =>
  createInvite({ email, agencyId: ws.agency.id, projectId: null, role: "member", invitedBy: ws.owner.id });

describe("accepting an invite", () => {
  it("lets the invited person choose their own name and password, joins them and signs them in", async () => {
    const ws = await createWorkspace();
    const { token } = await agencyInvite(ws, "carol@x.test");

    const response = await accept({ token, name: "Carol", password: "carol-own-secret" });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ next: `/${ws.agency.slug}` });

    const [carol] = await db.select().from(users).where(eq(users.email, "carol@x.test"));
    expect(carol.name).toBe("Carol");
    expect(await verifyPassword(carol.password, "carol-own-secret")).toBe(true);
    expect(await db.select().from(agencyMembers).where(eq(agencyMembers.userId, carol.id))).toMatchObject([
      { agencyId: ws.agency.id, role: "member" },
    ]);

    const cookie = sessionCookie(response);
    expect(cookie).toBeTruthy();
    const whoami = await me(jsonRequest("/api/auth/me", { cookie: cookie! }));
    expect((await whoami.json()).user.email).toBe("carol@x.test");
  });

  it("works once: a used link creates nothing more", async () => {
    const ws = await createWorkspace();
    const { token } = await agencyInvite(ws, "carol@x.test");
    await accept({ token, name: "Carol", password: "carol-own-secret" });

    const again = await accept({ token, name: "Mallory", password: "mallory-secret" });
    expect(again.status).toBe(404);
    expect(sessionCookie(again)).toBeNull();
    const [carol] = await db.select().from(users).where(eq(users.email, "carol@x.test"));
    expect(carol.name).toBe("Carol");
    expect(await findPendingInvite(token)).toBeNull();
  });

  it("refuses an expired link and an unknown link", async () => {
    const ws = await createWorkspace();
    const { token, invite } = await agencyInvite(ws, "carol@x.test");
    await db
      .update(invites)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(invites.id, invite.id));

    expect((await accept({ token, name: "Carol", password: "carol-own-secret" })).status).toBe(404);
    expect((await accept({ token: "x".repeat(43), name: "Carol", password: "carol-own-secret" })).status).toBe(404);
    expect(await findPendingInvite(token)).toBeNull();
    expect(await db.select().from(users).where(eq(users.email, "carol@x.test"))).toEqual([]);
  });

  it("asks a new person for a name and a password of at least 8 characters", async () => {
    const ws = await createWorkspace();
    const { token } = await agencyInvite(ws, "carol@x.test");

    expect((await accept({ token, name: "Carol", password: "short" })).status).toBe(400);
    expect((await accept({ token, password: "carol-own-secret" })).status).toBe(400);
    expect((await accept({ token })).status).toBe(400);
    expect(await db.select().from(users).where(eq(users.email, "carol@x.test"))).toEqual([]);
    expect((await accept({ token, name: "Carol", password: "carol-own-secret" })).status).toBe(200);
  });

  it("joins only the invited project for a project invite and lands on its board", async () => {
    const ws = await createWorkspace();
    const { token } = await createInvite({
      email: "dave@x.test",
      agencyId: ws.agency.id,
      projectId: ws.project.id,
      role: "client",
      invitedBy: ws.owner.id,
    });

    const pending = await findPendingInvite(token);
    expect(pending).toMatchObject({
      email: "dave@x.test",
      agencyName: ws.agency.name,
      projectName: ws.project.name,
      inviterName: ws.owner.name,
      hasAccount: false,
    });

    const response = await accept({ token, name: "Dave", password: "dave-own-secret" });
    expect(await response.json()).toEqual({ next: `/${ws.agency.slug}/${ws.project.slug}` });
    const [dave] = await db.select().from(users).where(eq(users.email, "dave@x.test"));
    expect(await db.select().from(projectMembers).where(eq(projectMembers.userId, dave.id))).toMatchObject([
      { projectId: ws.project.id, role: "client" },
    ]);
    expect(await db.select().from(agencyMembers).where(eq(agencyMembers.userId, dave.id))).toEqual([]);
  });

  it("gives nothing to an account that appeared in the meantime: the link alone never joins an existing account", async () => {
    const ws = await createWorkspace();
    const { token } = await agencyInvite(ws, "carol@x.test");
    const carol = await createUser({ email: "carol@x.test", name: "Carol Original" });
    expect(await findPendingInvite(token)).toMatchObject({ hasAccount: true, projectName: null });

    const response = await accept({ token, name: "Someone Else", password: "another-secret" });
    expect(response.status).toBe(409);
    expect((await response.json()).error).toContain("already has an account");
    expect(sessionCookie(response)).toBeNull();
    const [after] = await db.select().from(users).where(eq(users.id, carol.id));
    expect(after).toMatchObject({ name: "Carol Original", password: carol.password });
    expect(await db.select().from(agencyMembers).where(eq(agencyMembers.userId, carol.id))).toEqual([]);
  });

  it("stops working when the person who sent it can no longer add people", async () => {
    const ws = await createWorkspace();
    const second = await createUser({ name: "Second Owner" });
    await db.insert(agencyMembers).values({ agencyId: ws.agency.id, userId: second.id, role: "owner" });
    const { token } = await createInvite({ email: "carol@x.test", agencyId: ws.agency.id, projectId: null, role: "owner", invitedBy: second.id });
    expect(await findPendingInvite(token)).not.toBeNull();

    await db.update(agencyMembers).set({ role: "member" }).where(eq(agencyMembers.userId, second.id));
    expect(await findPendingInvite(token)).toBeNull();
    expect((await accept({ token, name: "Carol", password: "carol-own-secret" })).status).toBe(404);
    expect(await db.select().from(users).where(eq(users.email, "carol@x.test"))).toEqual([]);
  });

  it("keeps working for a project invite sent by a manager, until that manager is removed", async () => {
    const ws = await createWorkspace();
    const manager = await createUser({ name: "Mgr" });
    await db.insert(projectMembers).values({ projectId: ws.project.id, userId: manager.id, role: "manager" });
    const { token } = await createInvite({ email: "dave@x.test", agencyId: ws.agency.id, projectId: ws.project.id, role: "client", invitedBy: manager.id });
    expect(await findPendingInvite(token)).toMatchObject({ inviterName: "Mgr" });

    await db.delete(projectMembers).where(eq(projectMembers.userId, manager.id));
    expect((await accept({ token, name: "Dave", password: "dave-own-secret" })).status).toBe(404);
  });

  it("joins every place that the new person was invited to, from whichever link they open first", async () => {
    const ws = await createWorkspace();
    const other = await createWorkspace();
    const first = await createInvite({ email: "carol@x.test", agencyId: ws.agency.id, projectId: ws.project.id, role: "client", invitedBy: ws.owner.id });
    const second = await createInvite({ email: "carol@x.test", agencyId: other.agency.id, projectId: null, role: "member", invitedBy: other.owner.id });

    const response = await accept({ token: first.token, name: "Carol", password: "carol-own-secret" });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ next: `/${ws.agency.slug}/${ws.project.slug}` });

    const [carol] = await db.select().from(users).where(eq(users.email, "carol@x.test"));
    expect(await db.select().from(projectMembers).where(eq(projectMembers.userId, carol.id))).toMatchObject([
      { projectId: ws.project.id, role: "client" },
    ]);
    expect(await db.select().from(agencyMembers).where(eq(agencyMembers.userId, carol.id))).toMatchObject([
      { agencyId: other.agency.id, role: "member" },
    ]);
    expect((await db.select().from(invites)).every((row) => row.acceptedAt !== null)).toBe(true);
    expect(await findPendingInvite(second.token)).toBeNull();
  });

  it("gives the newest role when two other links lead to the same place, and nothing for a role that does not fit the place", async () => {
    const ws = await createWorkspace();
    const roomy = await createWorkspace();
    const opened = await agencyInvite(ws, "carol@x.test");
    const older = await createInvite({ email: "carol@x.test", agencyId: roomy.agency.id, projectId: null, role: "owner", invitedBy: roomy.owner.id });
    await db.update(invites).set({ createdAt: new Date(Date.now() - 60_000) }).where(eq(invites.id, older.invite.id));
    await createInvite({ email: "carol@x.test", agencyId: roomy.agency.id, projectId: null, role: "member", invitedBy: roomy.owner.id });
    const misfit = await createInvite({ email: "carol@x.test", agencyId: roomy.agency.id, projectId: roomy.project.id, role: "owner", invitedBy: roomy.owner.id });

    expect((await accept({ token: opened.token, name: "Carol", password: "carol-own-secret" })).status).toBe(200);

    const [carol] = await db.select().from(users).where(eq(users.email, "carol@x.test"));
    const memberships = await db.select().from(agencyMembers).where(eq(agencyMembers.userId, carol.id));
    expect(memberships.find((row) => row.agencyId === roomy.agency.id)?.role).toBe("member");
    expect(await db.select().from(projectMembers).where(eq(projectMembers.userId, carol.id))).toEqual([]);
    expect((await db.select().from(invites).where(isNull(invites.acceptedAt))).map((row) => row.id)).toEqual([misfit.invite.id]);
  });

  it("joins nothing through another link that is expired, sent by someone who lost the right, or addressed to someone else", async () => {
    const ws = await createWorkspace();
    const expiredPlace = await createWorkspace();
    const orphanedPlace = await createWorkspace();
    const strangerPlace = await createWorkspace();
    const opened = await agencyInvite(ws, "carol@x.test");
    const expired = await agencyInvite(expiredPlace, "carol@x.test");
    await db.update(invites).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(invites.id, expired.invite.id));
    const orphaned = await createInvite({ email: "carol@x.test", agencyId: orphanedPlace.agency.id, projectId: null, role: "owner", invitedBy: orphanedPlace.member.id });
    const stranger = await agencyInvite(strangerPlace, "dave@x.test");

    expect((await accept({ token: opened.token, name: "Carol", password: "carol-own-secret" })).status).toBe(200);

    const [carol] = await db.select().from(users).where(eq(users.email, "carol@x.test"));
    expect((await db.select().from(agencyMembers).where(eq(agencyMembers.userId, carol.id))).map((row) => row.agencyId)).toEqual([
      ws.agency.id,
    ]);
    const untouched = await db.select().from(invites).where(isNull(invites.acceptedAt));
    expect(untouched.map((row) => row.id).sort()).toEqual([expired.invite.id, orphaned.invite.id, stranger.invite.id].sort());
    expect(await findPendingInvite(stranger.token)).not.toBeNull();
  });

  it("refuses a link for an account that was deactivated", async () => {
    const ws = await createWorkspace();
    const { token } = await agencyInvite(ws, "gone@x.test");
    await createUser({ email: "gone@x.test", isDeleted: true });
    expect(await findPendingInvite(token)).toBeNull();
    expect((await accept({ token, name: "Gone", password: "gone-own-secret" })).status).toBe(409);
  });
});

describe("the invite page address", () => {
  it("cannot be taken by an agency slug", () => {
    expect(RESERVED_AGENCY_SLUGS).toContain("invite");
  });
});
