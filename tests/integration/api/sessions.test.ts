import { describe, expect, it } from "vitest";
import { GET as listRoute } from "@/app/api/[agencySlug]/[projectSlug]/sessions/route";
import { PATCH as patchRoute } from "@/app/api/[agencySlug]/[projectSlug]/sessions/[sessionId]/route";
import { addComment } from "@/lib/data/comments";
import { markRead, unreadMessages } from "@/lib/data/sessions";
import { addProjectMember, createProject, createRepository, createSession, createTask, createUser, createWorkspace } from "../../helpers/factories";
import { jsonRequest } from "../../helpers/request";
import { cookieFor } from "../../helpers/session";

type Workspace = Awaited<ReturnType<typeof createWorkspace>>;
type Person = Workspace["owner"];

const CLAUDE_SESSION_ID = "5f0c2a52-0d6e-4b57-9a55-6f6f4e1f2b11";
const day = (number: number) => new Date(Date.UTC(2026, 9, number));
const params = (ws: Workspace) => ({ agencySlug: ws.agency.slug, projectSlug: ws.project.slug });

const list = async (ws: Workspace, user: Person) =>
  listRoute(jsonRequest("/x", { cookie: await cookieFor(user) }), { params: Promise.resolve(params(ws)) });
const sessionsFor = async (ws: Workspace, user: Person) => (await (await list(ws, user)).json()).sessions;

const patch = async (ws: Workspace, user: Person, sessionId: string, body: unknown = { ended: true }) =>
  patchRoute(jsonRequest("/x", { method: "PATCH", cookie: await cookieFor(user), body }), { params: Promise.resolve({ ...params(ws), sessionId }) });

describe("GET /api/[agencySlug]/[projectSlug]/sessions", () => {
  it("lists what a person needs to follow and to resume each session, and not where it runs", async () => {
    const ws = await createWorkspace();
    const repository = await createRepository(ws.project.id);
    const session = await createSession(ws.project.id, ws.member.id, {
      name: "Build search",
      claudeSessionId: CLAUDE_SESSION_ID,
      directory: "/repos/app",
      host: "laptop",
      repositoryId: repository.id,
    });
    expect(await sessionsFor(ws, ws.owner)).toEqual([
      {
        id: session.id,
        name: "Build search",
        state: "running",
        repositoryId: repository.id,
        resumeCommand: `cd '/repos/app' && claude --resume ${CLAUDE_SESSION_ID}`,
        lastSeenAt: session.lastSeenAt.toISOString(),
        endedAt: null,
        startedBy: { id: ws.member.id, name: "Member" },
        mayEnd: true,
        taskCount: 0,
        waitingCount: 0,
      },
    ]);
  });

  it("counts the tasks of each session, and the comments that the session would get", async () => {
    const ws = await createWorkspace();
    const [busy, quiet] = [await createSession(ws.project.id, ws.owner.id, { name: "Busy" }), await createSession(ws.project.id, ws.owner.id, { name: "Quiet" })];
    const first = await createTask(ws.project.id, { sessionId: busy.id });
    const second = await createTask(ws.project.id, { sessionId: busy.id });
    const deleted = await createTask(ws.project.id, { sessionId: busy.id, isDeleted: true });
    await createTask(ws.project.id, { sessionId: quiet.id });
    await createTask(ws.project.id);
    const counts = async () =>
      Object.fromEntries(
        (await sessionsFor(ws, ws.member)).map((session: { name: string; taskCount: number; waitingCount: number }) => [session.name, [session.taskCount, session.waitingCount]]),
      );

    for (const task of [first, second, deleted]) await addComment(task.id, ws.owner.id, "Look again", "person");
    await addComment(first.id, ws.client.id, "Any news?", "person");
    await addComment(first.id, ws.owner.id, "On it", "agent");
    expect(await counts()).toEqual({ Busy: [2, 2], Quiet: [1, 0] });

    const [oldest] = await unreadMessages(ws.project.id, busy.id);
    await markRead(ws.project.id, busy.id, oldest.seq);
    expect(await counts()).toEqual({ Busy: [2, 1], Quiet: [1, 0] });
  });

  it("puts open sessions first, and lists only the 50 ended sessions that ended last", async () => {
    const ws = await createWorkspace();
    for (let number = 1; number <= 52; number += 1) await createSession(ws.project.id, ws.owner.id, { name: `Ended ${number}`, endedAt: day(number) });
    await createSession(ws.project.id, ws.owner.id, { name: "Idle", lastSeenAt: day(1) });
    await createSession(ws.project.id, ws.owner.id, { name: "Running" });
    await createSession((await createProject(ws.agency.id)).id, ws.owner.id, { name: "Elsewhere" });

    const names = (await sessionsFor(ws, ws.owner)).map((session: { name: string }) => session.name);
    expect(names).toHaveLength(52);
    expect(names.slice(0, 4)).toEqual(["Running", "Idle", "Ended 52", "Ended 51"]);
    expect(names.at(-1)).toBe("Ended 3");
  });

  it("says which sessions the person may end", async () => {
    const ws = await createWorkspace();
    const contributor = await createUser();
    await addProjectMember(ws.project.id, contributor.id, "contributor");
    await createSession(ws.project.id, contributor.id, { name: "Own" });
    await createSession(ws.project.id, ws.owner.id, { name: "Foreign" });
    await createSession(ws.project.id, contributor.id, { name: "Ended", endedAt: day(1) });
    const endable = async (user: Person) =>
      (await sessionsFor(ws, user)).filter(({ mayEnd }: { mayEnd: boolean }) => mayEnd).map(({ name }: { name: string }) => name).sort();
    expect(await endable(contributor)).toEqual(["Own"]);
    expect(await endable(ws.member)).toEqual(["Foreign", "Own"]);
  });

  it("is there for everyone who works on the project, and is not found by a client or a stranger", async () => {
    const ws = await createWorkspace();
    const contributor = await createUser();
    await addProjectMember(ws.project.id, contributor.id, "contributor");
    await createSession(ws.project.id, ws.owner.id);
    for (const user of [ws.owner, ws.member, contributor]) expect(await sessionsFor(ws, user)).toHaveLength(1);

    const [forClient, forStranger] = [await list(ws, ws.client), await list(ws, ws.outsider)];
    expect([forClient.status, forStranger.status]).toEqual([404, 404]);
    expect(await forClient.json()).toEqual(await forStranger.json());
    expect((await listRoute(jsonRequest("/x"), { params: Promise.resolve(params(ws)) })).status).toBe(401);
  });
});

describe("PATCH /api/[agencySlug]/[projectSlug]/sessions/[sessionId]", () => {
  it("ends a session for an owner, a manager, a member, and the contributor who started it", async () => {
    const ws = await createWorkspace();
    const [manager, contributor] = [await createUser(), await createUser()];
    await addProjectMember(ws.project.id, manager.id, "manager");
    await addProjectMember(ws.project.id, contributor.id, "contributor");
    for (const [user, starter] of [[ws.owner, ws.member], [manager, ws.owner], [ws.member, ws.owner], [contributor, contributor]]) {
      const session = await createSession(ws.project.id, starter.id, { name: "Search" });
      const response = await patch(ws, user, session.id);
      expect(response.status).toBe(200);
      expect((await response.json()).session).toMatchObject({ id: session.id, name: "Search", state: "ended", endedAt: expect.any(String) });
      expect((await sessionsFor(ws, ws.owner)).find(({ id }: { id: string }) => id === session.id).state).toBe("ended");
    }
  });

  it("refuses a contributor who did not start the session", async () => {
    const ws = await createWorkspace();
    const contributor = await createUser();
    await addProjectMember(ws.project.id, contributor.id, "contributor");
    const session = await createSession(ws.project.id, ws.owner.id);
    expect((await patch(ws, contributor, session.id)).status).toBe(403);
    expect(await sessionsFor(ws, ws.owner)).toEqual([expect.objectContaining({ id: session.id, endedAt: null })]);
  });

  it("does not find a session for a client or a stranger, nor a session of another project", async () => {
    const ws = await createWorkspace();
    const session = await createSession(ws.project.id, ws.owner.id);
    const foreign = await createSession((await createProject(ws.agency.id)).id, ws.owner.id);
    for (const user of [ws.client, ws.outsider]) expect((await patch(ws, user, session.id)).status).toBe(404);
    expect((await patch(ws, ws.owner, foreign.id)).status).toBe(404);
    expect(await sessionsFor(ws, ws.owner)).toEqual([expect.objectContaining({ id: session.id, endedAt: null })]);
  });

  it("can only end a session, and rejects a malformed id", async () => {
    const ws = await createWorkspace();
    const session = await createSession(ws.project.id, ws.owner.id);
    for (const body of [{ ended: false }, {}, { name: "Renamed" }, "{"]) expect((await patch(ws, ws.owner, session.id, body)).status).toBe(400);
    expect((await patch(ws, ws.owner, "nope")).status).toBe(400);
  });
});
