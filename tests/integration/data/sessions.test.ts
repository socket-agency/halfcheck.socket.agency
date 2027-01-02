import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { agentSessions, comments, tasks, users } from "@/db/schema";
import { addComment } from "@/lib/data/comments";
import { deleteProject } from "@/lib/data/projects";
import { deleteRepository } from "@/lib/data/repositories";
import { assertProjectSession, endSession, findSessionByClaudeId, listOpenSessionsOfProjects, listSessions, listSessionsWithCounts, markRead, startSession, touchSession, unreadMessages } from "@/lib/data/sessions";
import { updateTask } from "@/lib/data/tasks";
import { addProjectMember, createProject, createRepository, createSession, createTask, createUser, createWorkspace } from "../../helpers/factories";

const UNKNOWN_ID = "00000000-0000-4000-a000-000000000000";
const CLAUDE_SESSION_ID = "5f0c2a52-0d6e-4b57-9a55-6f6f4e1f2b11";
const LONG_AGO = new Date("2026-10-01T12:00:00.000Z");
const LATER = new Date("2026-10-02T12:00:00.000Z");

const stored = async (sessionId: string) => (await db.select().from(agentSessions).where(eq(agentSessions.id, sessionId)))[0];

describe("startSession", () => {
  it("records who started the session, where it runs and how to resume it", async () => {
    const { project, owner } = await createWorkspace();
    const repository = await createRepository(project.id);
    const input = { name: "Build search", claudeSessionId: CLAUDE_SESSION_ID, directory: "/repos/app", host: "laptop", repositoryId: repository.id };
    const session = await startSession(project.id, owner.id, input);
    expect(session).toMatchObject({ ...input, projectId: project.id, startedBy: owner.id, readSeq: 0, endedAt: null });
    expect(session.startedAt).toBeInstanceOf(Date);
    expect(session.lastSeenAt).toBeInstanceOf(Date);
  });

  it("starts a new session each time when the Claude Code session id is not known", async () => {
    const { project, owner } = await createWorkspace();
    const first = await startSession(project.id, owner.id, { name: "Search" });
    const second = await startSession(project.id, owner.id, { name: "Search" });
    expect(second.id).not.toBe(first.id);
    expect(first).toMatchObject({ claudeSessionId: null, directory: null, host: null, repositoryId: null });
  });

  it("returns the same session for the same Claude Code session, open again and seen now", async () => {
    const { project, owner } = await createWorkspace();
    const before = await createSession(project.id, owner.id, { claudeSessionId: CLAUDE_SESSION_ID, startedAt: LONG_AGO, lastSeenAt: LONG_AGO, endedAt: LATER });
    const resumed = await startSession(project.id, owner.id, { name: "Search", claudeSessionId: CLAUDE_SESSION_ID });
    expect(resumed).toMatchObject({ id: before.id, name: "Search", startedBy: owner.id, startedAt: LONG_AGO, endedAt: null });
    expect(resumed.lastSeenAt.getTime()).toBeGreaterThan(LATER.getTime());
    expect(await listSessions(project.id)).toHaveLength(1);
  });

  it("refuses the session of another person and leaves it as it was, unless the caller may take it over", async () => {
    const { project, owner, member } = await createWorkspace();
    const before = await createSession(project.id, owner.id, { claudeSessionId: CLAUDE_SESSION_ID, endedAt: LATER });
    const input = { name: "Mine now", claudeSessionId: CLAUDE_SESSION_ID, directory: "/elsewhere" };
    await expect(startSession(project.id, member.id, input)).rejects.toMatchObject({ code: "conflict" });
    expect(await stored(before.id)).toEqual(before);
    const taken = await startSession(project.id, member.id, input, { takesOver: true });
    expect(taken).toMatchObject({ id: before.id, ...input, startedBy: owner.id, endedAt: null });
  });

  it("updates the place of a resumed session when it is given, and keeps it otherwise", async () => {
    const { project, owner } = await createWorkspace();
    const [website, api] = [await createRepository(project.id), await createRepository(project.id)];
    const start = (place: object) => startSession(project.id, owner.id, { name: "Search", claudeSessionId: CLAUDE_SESSION_ID, ...place });
    const first = { directory: "/repos/website", host: "laptop", repositoryId: website.id };
    const moved = { directory: "/repos/api", host: "desktop", repositoryId: api.id };
    await start(first);
    expect(await start({})).toMatchObject(first);
    expect(await start(moved)).toMatchObject(moved);
  });

  it("refuses a Claude Code session that belongs to another project, and leaves that session as it was", async () => {
    const ws = await createWorkspace();
    const other = await createProject(ws.agency.id);
    const foreign = await createSession(other.id, ws.owner.id, { claudeSessionId: CLAUDE_SESSION_ID, endedAt: LATER });
    await expect(startSession(ws.project.id, ws.owner.id, { name: "Mine", claudeSessionId: CLAUDE_SESSION_ID })).rejects.toMatchObject({ code: "conflict" });
    expect(await stored(foreign.id)).toEqual(foreign);
    expect(await listSessions(ws.project.id)).toEqual([]);
  });

  it("refuses a repository of another project, for a new and for a resumed session", async () => {
    const ws = await createWorkspace();
    const foreign = await createRepository((await createProject(ws.agency.id)).id);
    const session = await createSession(ws.project.id, ws.owner.id, { claudeSessionId: CLAUDE_SESSION_ID });
    for (const claudeSessionId of [undefined, CLAUDE_SESSION_ID]) {
      await expect(startSession(ws.project.id, ws.owner.id, { name: "Search", claudeSessionId, repositoryId: foreign.id })).rejects.toMatchObject({ code: "invalid" });
    }
    expect(await listSessions(ws.project.id)).toEqual([expect.objectContaining(session)]);
  });
});

describe("endSession", () => {
  it("ends a session, and keeps the time of the first end when it is ended again", async () => {
    const { project, owner } = await createWorkspace();
    const running = await createSession(project.id, owner.id);
    expect(await endSession(project.id, running.id)).toMatchObject({ id: running.id, endedAt: expect.any(Date) });
    const ended = await createSession(project.id, owner.id, { endedAt: LONG_AGO });
    expect(await endSession(project.id, ended.id)).toMatchObject({ endedAt: LONG_AGO });
  });

  it("does not find an unknown session or a session of another project", async () => {
    const ws = await createWorkspace();
    const foreign = await createSession((await createProject(ws.agency.id)).id, ws.owner.id);
    for (const id of [foreign.id, UNKNOWN_ID]) await expect(endSession(ws.project.id, id)).rejects.toMatchObject({ code: "not_found" });
    expect((await stored(foreign.id)).endedAt).toBeNull();
  });

  it("ends only the sessions of one person when it is restricted to that person", async () => {
    const ws = await createWorkspace();
    const own = await createSession(ws.project.id, ws.member.id);
    const others = await createSession(ws.project.id, ws.owner.id);
    const startedBy = ws.member.id;
    expect(await endSession(ws.project.id, own.id, { startedBy })).toMatchObject({ id: own.id, endedAt: expect.any(Date) });
    await expect(endSession(ws.project.id, others.id, { startedBy })).rejects.toMatchObject({ code: "forbidden" });
    await expect(endSession(ws.project.id, UNKNOWN_ID, { startedBy })).rejects.toMatchObject({ code: "not_found" });
    expect(await stored(others.id)).toEqual(others);
  });
});

describe("listSessions", () => {
  it("lists the sessions of one project: open sessions by last sign of life, then ended sessions by their end", async () => {
    const ws = await createWorkspace();
    const add = (name: string, times: object) => createSession(ws.project.id, ws.owner.id, { name, ...times });
    await add("ended first", { lastSeenAt: LATER, endedAt: LONG_AGO });
    await add("seen long ago", { lastSeenAt: LONG_AGO });
    await add("ended last", { lastSeenAt: LONG_AGO, endedAt: LATER });
    await add("seen later", { lastSeenAt: LATER });
    await createSession((await createProject(ws.agency.id)).id, ws.owner.id);
    expect((await listSessions(ws.project.id)).map((session) => session.name)).toEqual(["seen later", "seen long ago", "ended last", "ended first"]);
  });

  it("says who started each session", async () => {
    const { project, member } = await createWorkspace();
    const session = await createSession(project.id, member.id);
    expect(await listSessions(project.id)).toEqual([{ ...session, starterName: "Member" }]);
  });
});

describe("the sessions of a deleted account", () => {
  it("are in no list of sessions", async () => {
    const { project, owner, member } = await createWorkspace();
    const kept = await createSession(project.id, owner.id);
    await createSession(project.id, member.id);
    await db.update(users).set({ isDeleted: true }).where(eq(users.id, member.id));
    for (const listed of [await listSessions(project.id), await listSessionsWithCounts(project.id), await listOpenSessionsOfProjects([project.id])]) {
      expect(listed.map(({ id }) => id)).toEqual([kept.id]);
    }
  });
});

describe("touchSession", () => {
  it("records a sign of life, and nothing else", async () => {
    const { project, owner } = await createWorkspace();
    const session = await createSession(project.id, owner.id, { lastSeenAt: LONG_AGO, endedAt: LATER });
    await touchSession(project.id, session.id);
    const touched = await stored(session.id);
    expect(touched.lastSeenAt.getTime()).toBeGreaterThan(LATER.getTime());
    expect(touched).toEqual({ ...session, lastSeenAt: touched.lastSeenAt });
  });

  it("records nothing for another person when it is restricted to the person who started the session", async () => {
    const { project, owner, member } = await createWorkspace();
    const session = await createSession(project.id, owner.id, { lastSeenAt: LONG_AGO });
    const task = await createTask(project.id, { sessionId: session.id });
    await addComment(task.id, owner.id, "One", "person");
    await touchSession(project.id, session.id, { startedBy: member.id });
    expect(await unreadMessages(project.id, session.id, { startedBy: member.id })).toHaveLength(1);
    expect(await stored(session.id)).toEqual(session);
    await touchSession(project.id, session.id, { startedBy: owner.id });
    expect((await stored(session.id)).lastSeenAt.getTime()).toBeGreaterThan(LATER.getTime());
  });

  it("does not find a session of another project", async () => {
    const ws = await createWorkspace();
    const foreign = await createSession((await createProject(ws.agency.id)).id, ws.owner.id, { lastSeenAt: LONG_AGO });
    await expect(touchSession(ws.project.id, foreign.id)).rejects.toMatchObject({ code: "not_found" });
    expect((await stored(foreign.id)).lastSeenAt).toEqual(LONG_AGO);
  });
});

describe("the comments that wait for a session", () => {
  async function sessionWithTask(overrides: object = {}) {
    const ws = await createWorkspace();
    const session = await createSession(ws.project.id, ws.owner.id, { lastSeenAt: LONG_AGO, ...overrides });
    const task = await createTask(ws.project.id, { title: "Search", sessionId: session.id });
    const waiting = async () => (await unreadMessages(ws.project.id, session.id)).map((message) => message.body);
    return { ws, session, task, waiting };
  }

  it("are a person's comments on its tasks, oldest first, each with its task and author", async () => {
    const { ws, session, task } = await sessionWithTask();
    const second = await createTask(ws.project.id, { title: "Index", sessionId: session.id });
    const first = await addComment(task.id, ws.owner.id, "Too slow", "person");
    await addComment(second.id, ws.member.id, "Add dates", "person");
    const messages = await unreadMessages(ws.project.id, session.id);
    expect(messages).toEqual([
      { seq: expect.any(Number), taskId: task.id, taskTitle: "Search", authorId: ws.owner.id, authorName: "Owner", authorRole: "owner", body: "Too slow", createdAt: first.createdAt },
      expect.objectContaining({ taskId: second.id, taskTitle: "Index", authorId: ws.member.id, authorName: "Member", authorRole: "member", body: "Add dates" }),
    ]);
    expect(messages[1].seq).toBeGreaterThan(messages[0].seq);
  });

  it("say the role of each author on the project", async () => {
    const { ws, session, task } = await sessionWithTask();
    const [manager, contributor] = [await createUser(), await createUser()];
    await addProjectMember(ws.project.id, manager.id, "manager");
    await addProjectMember(ws.project.id, contributor.id, "contributor");
    for (const author of [ws.owner, manager, ws.member, contributor]) await addComment(task.id, author.id, "Hi", "person");
    const messages = await unreadMessages(ws.project.id, session.id);
    expect(messages.map(({ authorId, authorRole }) => [authorId, authorRole])).toEqual([
      [ws.owner.id, "owner"],
      [manager.id, "manager"],
      [ws.member.id, "member"],
      [contributor.id, "contributor"],
    ]);
  });

  it("leave out the comments of a client, and of a person who is not on the project any more", async () => {
    const { ws, session, task, waiting } = await sessionWithTask();
    const elsewhere = await createProject(ws.agency.id);
    await addProjectMember(elsewhere.id, ws.client.id, "manager");
    await addComment(task.id, ws.client.id, "From the client", "person");
    await addComment(task.id, ws.outsider.id, "From a former member", "person");
    expect(await waiting()).toEqual([]);
    expect((await stored(session.id)).readSeq).toBe(0);
    await addComment(task.id, ws.owner.id, "From the team", "person");
    expect(await waiting()).toEqual(["From the team"]);
  });

  it("leave out the comments of a deleted account, also when they are counted", async () => {
    const { ws, task, waiting } = await sessionWithTask();
    await addComment(task.id, ws.member.id, "From a deleted account", "person");
    await addComment(task.id, ws.owner.id, "From the owner", "person");
    await db.update(users).set({ isDeleted: true }).where(eq(users.id, ws.member.id));
    expect(await waiting()).toEqual(["From the owner"]);
    expect((await listSessionsWithCounts(ws.project.id)).map(({ waitingCount }) => waitingCount)).toEqual([1]);
  });

  it("leave out an agent's comments, comments of unknown origin, and comments on deleted and on other tasks", async () => {
    const { ws, session, task, waiting } = await sessionWithTask();
    const deleted = await createTask(ws.project.id, { sessionId: session.id, isDeleted: true });
    const loose = await createTask(ws.project.id);
    const other = await createTask(ws.project.id, { sessionId: (await createSession(ws.project.id, ws.owner.id)).id });
    await addComment(task.id, ws.owner.id, "My answer", "agent");
    await db.insert(comments).values({ taskId: task.id, authorId: ws.owner.id, body: "Old" });
    for (const elsewhere of [deleted, loose, other]) await addComment(elsewhere.id, ws.owner.id, "Not for you", "person");
    expect(await waiting()).toEqual([]);
  });

  it("wait until they are marked as read, and a later comment waits again", async () => {
    const { ws, session, task, waiting } = await sessionWithTask();
    for (const body of ["One", "Two"]) await addComment(task.id, ws.owner.id, body, "person");
    const [one, two] = await unreadMessages(ws.project.id, session.id);
    expect(await waiting()).toEqual(["One", "Two"]);
    await markRead(ws.project.id, session.id, one.seq);
    expect(await waiting()).toEqual(["Two"]);
    await markRead(ws.project.id, session.id, two.seq);
    await addComment(task.id, ws.owner.id, "Three", "person");
    expect(await waiting()).toEqual(["Three"]);
  });

  it("are only the comments written after the session started", async () => {
    const ws = await createWorkspace();
    const task = await createTask(ws.project.id);
    const comment = (body: string) => addComment(task.id, ws.owner.id, body, "person");
    await comment("Before the session");
    const session = await startSession(ws.project.id, ws.owner.id, { name: "Search", claudeSessionId: CLAUDE_SESSION_ID });
    await updateTask(ws.project.id, task.id, { sessionId: session.id }, ws.owner.id);
    const waiting = async () => (await unreadMessages(ws.project.id, session.id)).map((message) => message.body);
    expect(await waiting()).toEqual([]);
    await comment("For the session");
    expect(await waiting()).toEqual(["For the session"]);
    await endSession(ws.project.id, session.id);
    await comment("While it was closed");
    await startSession(ws.project.id, ws.owner.id, { name: "Search", claudeSessionId: CLAUDE_SESSION_ID });
    expect(await waiting()).toEqual(["For the session", "While it was closed"]);
  });

  it("are only the comments written after the task joined the session", async () => {
    const { ws, session, waiting } = await sessionWithTask();
    const late = await createTask(ws.project.id);
    const comment = (body: string) => addComment(late.id, ws.owner.id, body, "person");
    await comment("Before the task joined");
    const join = (sessionId: string | null) => updateTask(ws.project.id, late.id, { sessionId }, ws.owner.id);
    await join(session.id);
    expect(await waiting()).toEqual([]);
    await comment("For the session");
    await join(session.id);
    expect(await waiting()).toEqual(["For the session"]);
    await join(null);
    await comment("Between two stays");
    await join(session.id);
    expect(await waiting()).toEqual([]);
  });

  it("never become unread again", async () => {
    const { ws, session } = await sessionWithTask({ readSeq: 50 });
    await markRead(ws.project.id, session.id, 20);
    expect((await stored(session.id)).readSeq).toBe(50);
  });

  it("are marked as read only up to the last comment that exists on the tasks of the session", async () => {
    const { ws, session, task, waiting } = await sessionWithTask();
    await addComment(task.id, ws.owner.id, "One", "person");
    const [one] = await unreadMessages(ws.project.id, session.id);
    await addComment((await createTask(ws.project.id)).id, ws.owner.id, "On another task", "person");
    await markRead(ws.project.id, session.id, one.seq + 1000);
    expect((await stored(session.id)).readSeq).toBe(one.seq);
    await addComment(task.id, ws.owner.id, "Two", "person");
    expect(await waiting()).toEqual(["Two"]);
  });

  it("are marked as read only for the person who started the session when it is restricted to that person", async () => {
    const { ws, session, task } = await sessionWithTask();
    await addComment(task.id, ws.owner.id, "One", "person");
    const [one] = await unreadMessages(ws.project.id, session.id);
    const before = await stored(session.id);
    for (const throughSeq of [one.seq, 0]) {
      await expect(markRead(ws.project.id, session.id, throughSeq, { startedBy: ws.member.id })).rejects.toMatchObject({ code: "forbidden" });
    }
    await expect(markRead(ws.project.id, UNKNOWN_ID, one.seq, { startedBy: ws.member.id })).rejects.toMatchObject({ code: "not_found" });
    expect(await stored(session.id)).toEqual(before);
    await markRead(ws.project.id, session.id, one.seq, { startedBy: ws.owner.id });
    expect((await stored(session.id)).readSeq).toBe(one.seq);
  });

  it("count as a sign of life when they are fetched or marked as read", async () => {
    for (const visit of [unreadMessages, (projectId: string, id: string) => markRead(projectId, id, 9), (projectId: string, id: string) => markRead(projectId, id, 0)]) {
      const { ws, session } = await sessionWithTask();
      await visit(ws.project.id, session.id);
      expect((await stored(session.id)).lastSeenAt.getTime()).toBeGreaterThan(LATER.getTime());
    }
  });

  it("are not found for a session of another project", async () => {
    const { ws } = await sessionWithTask();
    const foreign = await createSession((await createProject(ws.agency.id)).id, ws.owner.id);
    await expect(unreadMessages(ws.project.id, foreign.id)).rejects.toMatchObject({ code: "not_found" });
    await expect(markRead(ws.project.id, foreign.id, 9)).rejects.toMatchObject({ code: "not_found" });
    expect((await stored(foreign.id)).readSeq).toBe(0);
  });
});

describe("findSessionByClaudeId", () => {
  it("finds the session with a Claude Code id, only in the given projects", async () => {
    const ws = await createWorkspace();
    const other = await createProject(ws.agency.id);
    const session = await createSession(ws.project.id, ws.owner.id, { claudeSessionId: CLAUDE_SESSION_ID });
    expect(await findSessionByClaudeId([other.id, ws.project.id], CLAUDE_SESSION_ID)).toEqual(session);
    expect(await findSessionByClaudeId([other.id], CLAUDE_SESSION_ID)).toBeNull();
    expect(await findSessionByClaudeId([], CLAUDE_SESSION_ID)).toBeNull();
    expect(await findSessionByClaudeId([ws.project.id], UNKNOWN_ID)).toBeNull();
  });
});

describe("assertProjectSession", () => {
  it("accepts a session of the project and no session, and refuses a foreign and an unknown session", async () => {
    const ws = await createWorkspace();
    const own = await createSession(ws.project.id, ws.owner.id);
    const foreign = await createSession((await createProject(ws.agency.id)).id, ws.owner.id);
    for (const id of [own.id, null, undefined]) await expect(assertProjectSession(ws.project.id, id)).resolves.toBeUndefined();
    for (const id of [foreign.id, UNKNOWN_ID]) await expect(assertProjectSession(ws.project.id, id, db)).rejects.toMatchObject({ code: "invalid" });
  });
});

describe("a session and what it belongs to", () => {
  it("stays without a repository when the repository is removed, and goes with its project", async () => {
    const { project, owner } = await createWorkspace();
    const repository = await createRepository(project.id);
    const session = await createSession(project.id, owner.id, { repositoryId: repository.id });
    await deleteRepository(project.id, repository.id);
    expect(await stored(session.id)).toEqual({ ...session, repositoryId: null });
    await deleteProject(project.id);
    expect(await stored(session.id)).toBeUndefined();
  });

  it("leaves its tasks behind without a session when its record is removed", async () => {
    const { project, owner } = await createWorkspace();
    const session = await createSession(project.id, owner.id);
    const task = await createTask(project.id, { sessionId: session.id });
    await db.delete(agentSessions).where(eq(agentSessions.id, session.id));
    expect(await db.select().from(tasks).where(eq(tasks.id, task.id))).toEqual([{ ...task, sessionId: null }]);
  });
});
