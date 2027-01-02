import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { agentSessions, tasks } from "@/db/schema";
import { deleteProject } from "@/lib/data/projects";
import { deleteRepository } from "@/lib/data/repositories";
import { assertProjectSession, endSession, listSessions, startSession, touchSession } from "@/lib/data/sessions";
import { createProject, createRepository, createSession, createTask, createWorkspace } from "../../helpers/factories";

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
    const { project, owner, member } = await createWorkspace();
    const before = await createSession(project.id, owner.id, { claudeSessionId: CLAUDE_SESSION_ID, startedAt: LONG_AGO, lastSeenAt: LONG_AGO, endedAt: LATER });
    const resumed = await startSession(project.id, member.id, { name: "Search", claudeSessionId: CLAUDE_SESSION_ID });
    expect(resumed).toMatchObject({ id: before.id, name: "Search", startedBy: owner.id, startedAt: LONG_AGO, endedAt: null });
    expect(resumed.lastSeenAt.getTime()).toBeGreaterThan(LATER.getTime());
    expect(await listSessions(project.id)).toHaveLength(1);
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
    expect(await listSessions(ws.project.id)).toEqual([session]);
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

  it("does not find a session of another project", async () => {
    const ws = await createWorkspace();
    const foreign = await createSession((await createProject(ws.agency.id)).id, ws.owner.id, { lastSeenAt: LONG_AGO });
    await expect(touchSession(ws.project.id, foreign.id)).rejects.toMatchObject({ code: "not_found" });
    expect((await stored(foreign.id)).lastSeenAt).toEqual(LONG_AGO);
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
