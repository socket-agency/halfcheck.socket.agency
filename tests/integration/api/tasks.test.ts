import { describe, expect, it } from "vitest";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { taskEvents, tasks } from "@/db/schema";
import { GET as listTasks, POST as createTask } from "@/app/api/[agencySlug]/[projectSlug]/tasks/route";
import { DELETE as deleteTask, GET as getTask, PATCH as patchTask } from "@/app/api/[agencySlug]/[projectSlug]/tasks/[id]/route";
import { createFeature, createProject, createRepository, createSession, createTask as seedTask, createWorkspace } from "../../helpers/factories";
import { jsonRequest } from "../../helpers/request";
import { cookieFor } from "../../helpers/session";

type Workspace = Awaited<ReturnType<typeof createWorkspace>>;
const listParams = (ws: Workspace) => ({ params: Promise.resolve({ agencySlug: ws.agency.slug, projectSlug: ws.project.slug }) });
const taskParams = (ws: Workspace, id: string) => ({ params: Promise.resolve({ agencySlug: ws.agency.slug, projectSlug: ws.project.slug, id }) });

describe("GET /api/[agencySlug]/[projectSlug]/tasks", () => {
  it("lists live tasks of the project, honouring query-string filters", async () => {
    const ws = await createWorkspace();
    const other = await createProject(ws.agency.id);
    const todo = await seedTask(ws.project.id, { status: "todo", priority: "high" });
    await seedTask(ws.project.id, { status: "done" });
    await seedTask(ws.project.id, { isDeleted: true });
    await seedTask(other.id, { status: "todo" });
    const cookie = await cookieFor(ws.client);

    const all = await listTasks(jsonRequest("/x", { cookie }), listParams(ws));
    expect(all.status).toBe(200);
    expect((await all.json()).tasks).toHaveLength(2);

    const filtered = await listTasks(jsonRequest("/x?status=todo&priority=high", { cookie }), listParams(ws));
    expect((await filtered.json()).tasks.map((t: { id: string }) => t.id)).toEqual([todo.id]);
    expect((await listTasks(jsonRequest("/x", { cookie: await cookieFor(ws.outsider) }), listParams(ws))).status).toBe(404);
  });
});

describe("the repository filter in the address", () => {
  it("lists the tasks of a repository together with the tasks without a repository", async () => {
    const ws = await createWorkspace();
    const api = await createRepository(ws.project.id);
    const inApi = await seedTask(ws.project.id, { repositoryId: api.id });
    const general = await seedTask(ws.project.id);
    await seedTask(ws.project.id, { repositoryId: (await createRepository(ws.project.id)).id });

    const response = await listTasks(jsonRequest(`/x?repositoryId=${api.id},none`, { cookie: await cookieFor(ws.client) }), listParams(ws));
    const { tasks: listed } = await response.json();
    expect(listed.map((t: { id: string; repositoryId: string | null }) => [t.id, t.repositoryId])).toEqual([[inApi.id, api.id], [general.id, null]]);
  });
});

describe("the feature filter in the address", () => {
  it("lists the tasks of a feature together with the tasks without a feature, for a client too", async () => {
    const ws = await createWorkspace();
    const login = await createFeature(ws.project.id);
    const inLogin = await seedTask(ws.project.id, { featureId: login.id });
    const loose = await seedTask(ws.project.id);
    await seedTask(ws.project.id, { featureId: (await createFeature(ws.project.id)).id });

    const response = await listTasks(jsonRequest(`/x?featureId=${login.id},none`, { cookie: await cookieFor(ws.client) }), listParams(ws));
    const { tasks: listed } = await response.json();
    expect(listed.map((t: { id: string; featureId: string | null }) => [t.id, t.featureId])).toEqual([[inLogin.id, login.id], [loose.id, null]]);
  });
});

describe("the feature of a task over the REST routes", () => {
  it("is set by POST and PATCH, and refused when it is finished or of another project", async () => {
    const ws = await createWorkspace();
    const login = await createFeature(ws.project.id);
    const finished = await createFeature(ws.project.id, { finishedAt: new Date() });
    const foreign = await createFeature((await createProject(ws.agency.id)).id);
    const cookie = await cookieFor(ws.owner);
    const post = (featureId: string) => createTask(jsonRequest("/x", { method: "POST", cookie, body: { title: "x", featureId } }), listParams(ws));

    const created = await post(login.id);
    expect(created.status).toBe(201);
    const { task } = await created.json();
    expect(task).toMatchObject({ featureId: login.id });
    const patch = (featureId: string | null) => patchTask(jsonRequest("/x", { method: "PATCH", cookie, body: { featureId } }), taskParams(ws, task.id));
    expect((await (await patch(null)).json()).task).toMatchObject({ featureId: null });

    for (const refused of [await post(finished.id), await patch(finished.id)]) {
      expect(refused.status).toBe(400);
      expect(await refused.json()).toMatchObject({ error: "That feature is finished; reopen it first" });
    }
    expect((await post(foreign.id)).status).toBe(400);
    expect((await patch(foreign.id)).status).toBe(400);
  });
});

describe("POST /api/[agencySlug]/[projectSlug]/tasks", () => {
  it("creates a task for staff with the requested status and a derived team", async () => {
    const ws = await createWorkspace();
    const response = await createTask(
      jsonRequest("/x", { method: "POST", cookie: await cookieFor(ws.member), body: { title: "Ship", status: "todo", assignedTo: ws.client.id } }),
      listParams(ws),
    );
    expect(response.status).toBe(201);
    const { task } = await response.json();
    expect(task).toMatchObject({ projectId: ws.project.id, title: "Ship", status: "todo", team: "client", createdBy: ws.member.id, position: 1000 });
  });

  it("forces client-created tasks into the backlog", async () => {
    const ws = await createWorkspace();
    const response = await createTask(
      jsonRequest("/x", { method: "POST", cookie: await cookieFor(ws.client), body: { title: "Please", status: "done" } }),
      listParams(ws),
    );
    expect(response.status).toBe(201);
    expect((await response.json()).task.status).toBe("backlog");
  });

  it("puts a new task at the bottom of its column when asked, and on top otherwise", async () => {
    const ws = await createWorkspace();
    await seedTask(ws.project.id, { status: "todo", position: 1000 });
    await seedTask(ws.project.id, { status: "todo", position: 2000 });
    await seedTask(ws.project.id, { status: "todo", position: 9000, isDeleted: true });
    await seedTask(ws.project.id, { status: "done", position: 7000 });
    const positionOf = async (body: Record<string, unknown>) => {
      const response = await createTask(jsonRequest("/x", { method: "POST", cookie: await cookieFor(ws.owner), body }), listParams(ws));
      return (await response.json()).task.position;
    };
    expect(await positionOf({ title: "Last", status: "todo", place: "bottom" })).toBe(3000);
    expect(await positionOf({ title: "First", status: "todo" })).toBe(0);
    expect(await positionOf({ title: "Also first", status: "todo", place: "top" })).toBe(-1000);
    expect(await positionOf({ title: "Alone", status: "in_review", place: "bottom" })).toBe(1000);
  });

  it("puts a client's task at the bottom of the backlog, whatever column was asked for", async () => {
    const ws = await createWorkspace();
    await seedTask(ws.project.id, { status: "backlog", position: 4000 });
    await seedTask(ws.project.id, { status: "done", position: 9000 });
    const body = { title: "Please", status: "done", place: "bottom" };
    const response = await createTask(jsonRequest("/x", { method: "POST", cookie: await cookieFor(ws.client), body }), listParams(ws));
    expect((await response.json()).task).toMatchObject({ status: "backlog", position: 5000 });
  });

  it("rejects bad input, people outside the project and strangers", async () => {
    const ws = await createWorkspace();
    const post = async (user: typeof ws.owner, body: unknown) =>
      createTask(jsonRequest("/x", { method: "POST", cookie: await cookieFor(user), body }), listParams(ws));
    expect((await post(ws.owner, { title: "" })).status).toBe(400);
    expect((await post(ws.owner, { title: "x", dueDate: "2026-02-30" })).status).toBe(400);
    expect((await post(ws.owner, { title: "x", place: "middle" })).status).toBe(400);
    expect((await post(ws.owner, { title: "x", assignedTo: ws.outsider.id })).status).toBe(400);
    expect((await post(ws.outsider, { title: "x" })).status).toBe(404);
  });
});

describe("GET /api/[agencySlug]/[projectSlug]/tasks/[id]", () => {
  it("reads a task inside the project only", async () => {
    const ws = await createWorkspace();
    const other = await createProject(ws.agency.id);
    const task = await seedTask(ws.project.id);
    const foreign = await seedTask(other.id);
    const cookie = await cookieFor(ws.client);
    expect((await getTask(jsonRequest("/x", { cookie }), taskParams(ws, task.id))).status).toBe(200);
    expect((await getTask(jsonRequest("/x", { cookie }), taskParams(ws, foreign.id))).status).toBe(404);
    expect((await getTask(jsonRequest("/x", { cookie }), taskParams(ws, "nope"))).status).toBe(400);
  });
});

describe("PATCH /api/[agencySlug]/[projectSlug]/tasks/[id]", () => {
  it("lets staff change any field and logs the changes", async () => {
    const ws = await createWorkspace();
    const task = await seedTask(ws.project.id, { status: "todo" });
    const response = await patchTask(
      jsonRequest("/x", { method: "PATCH", cookie: await cookieFor(ws.member), body: { status: "in_progress", title: "Renamed" } }),
      taskParams(ws, task.id),
    );
    expect(response.status).toBe(200);
    expect((await response.json()).task).toMatchObject({ status: "in_progress", title: "Renamed" });
    const types = (await db.select().from(taskEvents).where(eq(taskEvents.taskId, task.id)).orderBy(asc(taskEvents.seq))).map((e) => e.type);
    expect(types.sort()).toEqual(["status_changed", "title_changed"]);
  });

  it("limits clients to their own backlog tasks and to safe fields", async () => {
    const ws = await createWorkspace();
    const own = await seedTask(ws.project.id, { status: "backlog", createdBy: ws.client.id });
    const theirs = await seedTask(ws.project.id, { status: "backlog", createdBy: ws.owner.id });
    const cookie = await cookieFor(ws.client);
    const patch = (id: string, body: unknown) => patchTask(jsonRequest("/x", { method: "PATCH", cookie, body }), taskParams(ws, id));

    expect((await patch(own.id, { title: "Edited", priority: "high" })).status).toBe(200);
    const repository = await createRepository(ws.project.id);
    const moved = await patch(own.id, { repositoryId: repository.id });
    expect(moved.status).toBe(200);
    expect((await moved.json()).task).toMatchObject({ repositoryId: repository.id });
    const feature = await createFeature(ws.project.id);
    const grouped = await patch(own.id, { featureId: feature.id });
    expect(grouped.status).toBe(200);
    expect((await grouped.json()).task).toMatchObject({ featureId: feature.id });
    expect((await patch(own.id, { status: "todo" })).status).toBe(403);
    expect((await patch(theirs.id, { title: "Nope" })).status).toBe(403);
    await db.update(tasks).set({ status: "todo" }).where(eq(tasks.id, own.id));
    expect((await patch(own.id, { title: "Too late" })).status).toBe(403);
  });

  it("rejects invalid bodies and unknown tasks", async () => {
    const ws = await createWorkspace();
    const task = await seedTask(ws.project.id);
    const cookie = await cookieFor(ws.owner);
    expect((await patchTask(jsonRequest("/x", { method: "PATCH", cookie, body: { priority: "extreme" } }), taskParams(ws, task.id))).status).toBe(400);
    expect((await patchTask(jsonRequest("/x", { method: "PATCH", cookie, body: "{" }), taskParams(ws, task.id))).status).toBe(400);
    expect((await patchTask(jsonRequest("/x", { method: "PATCH", cookie, body: { title: "x" } }), taskParams(ws, "00000000-0000-4000-a000-000000000000"))).status).toBe(404);
  });
});

describe("DELETE /api/[agencySlug]/[projectSlug]/tasks/[id]", () => {
  it("soft-deletes for staff and refuses contributors and clients", async () => {
    const ws = await createWorkspace();
    const freelancer = (await createWorkspace()).outsider;
    await db.insert((await import("@/db/schema")).projectMembers).values({ projectId: ws.project.id, userId: freelancer.id, role: "contributor" });
    const task = await seedTask(ws.project.id, { createdBy: ws.client.id });
    const remove = async (user: typeof ws.owner) => deleteTask(jsonRequest("/x", { method: "DELETE", cookie: await cookieFor(user) }), taskParams(ws, task.id));

    expect((await remove(ws.client)).status).toBe(403);
    expect((await remove(freelancer)).status).toBe(403);
    expect((await remove(ws.member)).status).toBe(200);
    expect((await db.select().from(tasks).where(eq(tasks.id, task.id)))[0].isDeleted).toBe(true);
    expect((await remove(ws.owner)).status).toBe(404);
  });
});

describe("review checks over the API", () => {
  it("lets a person pass the human review, and leaves the Opus and Fable reviews to agents", async () => {
    const ws = await createWorkspace();
    const task = await seedTask(ws.project.id, { status: "in_review" });
    const patch = async (reviews: Record<string, boolean>) =>
      patchTask(jsonRequest("/x", { method: "PATCH", cookie: await cookieFor(ws.owner), body: { reviews } }), taskParams(ws, task.id));

    const human = await patch({ human: true });
    expect(human.status).toBe(200);
    expect((await human.json()).task.reviewsPassed).toEqual(["human"]);
    expect((await patch({ opus: true })).status).toBe(403);
    expect((await patch({ fable: true })).status).toBe(403);
    expect((await db.select().from(tasks).where(eq(tasks.id, task.id)))[0].reviewsPassed).toEqual(["human"]);
  });

  it("shows a client the human review only", async () => {
    const ws = await createWorkspace();
    const task = await seedTask(ws.project.id, { status: "in_review", reviewsPassed: ["human", "opus"] });
    const waiting = await seedTask(ws.project.id, { status: "in_review", reviewsPassed: ["opus", "fable"] });
    const client = await cookieFor(ws.client);
    const passedOf = async (response: Response) =>
      Object.fromEntries(((await response.json()).tasks as Array<{ id: string; reviewsPassed: string[] }>).map((t) => [t.id, t.reviewsPassed]));

    expect(await passedOf(await listTasks(jsonRequest("/x", { cookie: client }), listParams(ws)))).toEqual({
      [task.id]: ["human"],
      [waiting.id]: [],
    });
    expect((await (await getTask(jsonRequest("/x", { cookie: client }), taskParams(ws, task.id))).json()).task.reviewsPassed).toEqual(["human"]);
    expect(await passedOf(await listTasks(jsonRequest("/x?reviewOwed=fable", { cookie: client }), listParams(ws)))).toEqual({});
    expect(await passedOf(await listTasks(jsonRequest("/x?reviewOwed=human,fable", { cookie: client }), listParams(ws)))).toEqual({
      [waiting.id]: [],
    });

    const member = await cookieFor(ws.member);
    expect(await passedOf(await listTasks(jsonRequest("/x?reviewOwed=fable", { cookie: member }), listParams(ws)))).toEqual({
      [task.id]: ["human", "opus"],
    });
  });
});

describe("who created a task, over the REST routes", () => {
  it("marks a task that was created in the app as created by a person", async () => {
    const ws = await createWorkspace();
    const response = await createTask(
      jsonRequest("/x", { method: "POST", cookie: await cookieFor(ws.member), body: { title: "By hand" } }),
      listParams(ws),
    );
    expect((await response.json()).task.createdVia).toBe("person");
  });

  it("does not tell a client that an agent created a task", async () => {
    const ws = await createWorkspace();
    const byAgent = await seedTask(ws.project.id, { createdVia: "agent" });

    const asClient = await getTask(jsonRequest("/x", { cookie: await cookieFor(ws.client) }), taskParams(ws, byAgent.id));
    expect((await asClient.json()).task.createdVia).toBeNull();
    const listed = await listTasks(jsonRequest("/x", { cookie: await cookieFor(ws.client) }), listParams(ws));
    expect((await listed.json()).tasks.map((task: { createdVia: unknown }) => task.createdVia)).toEqual([null]);

    const asMember = await getTask(jsonRequest("/x", { cookie: await cookieFor(ws.member) }), taskParams(ws, byAgent.id));
    expect((await asMember.json()).task.createdVia).toBe("agent");
  });

  it("orders a client's list by priority without the creator, so that the order tells nothing about it", async () => {
    const ws = await createWorkspace();
    const byAgent = await seedTask(ws.project.id, { priority: "high", createdVia: "agent", position: 1000 });
    const byPerson = await seedTask(ws.project.id, { priority: "high", createdVia: "person", position: 2000 });
    const ids = async (user: Workspace["owner"]) => {
      const response = await listTasks(jsonRequest("/x?sort=priority&order=desc", { cookie: await cookieFor(user) }), listParams(ws));
      return (await response.json()).tasks.map((task: { id: string }) => task.id);
    };

    expect(await ids(ws.client)).toEqual([byAgent.id, byPerson.id]);
    expect(await ids(ws.member)).toEqual([byPerson.id, byAgent.id]);
  });
});

describe("the session of a task, over the REST routes", () => {
  const sessionsIn = async (response: Response) => (await response.json()).tasks.map((task: { id: string; sessionId: string | null }) => [task.id, task.sessionId]);

  it("is shown to everyone but a client, and filters the list", async () => {
    const ws = await createWorkspace();
    const session = await createSession(ws.project.id, ws.owner.id);
    const inSession = await seedTask(ws.project.id, { sessionId: session.id });
    const loose = await seedTask(ws.project.id);
    const list = async (user: Workspace["owner"], query = "") =>
      sessionsIn(await listTasks(jsonRequest(`/x${query}`, { cookie: await cookieFor(user) }), listParams(ws)));

    expect(await list(ws.member)).toEqual([[inSession.id, session.id], [loose.id, null]]);
    expect(await list(ws.member, `?sessionId=${session.id}`)).toEqual([[inSession.id, session.id]]);
    expect(await list(ws.member, "?sessionId=none")).toEqual([[loose.id, null]]);
    expect(await list(ws.client)).toEqual([[inSession.id, null], [loose.id, null]]);

    const asClient = await getTask(jsonRequest("/x", { cookie: await cookieFor(ws.client) }), taskParams(ws, inSession.id));
    expect((await asClient.json()).task.sessionId).toBeNull();
    const asMember = await getTask(jsonRequest("/x", { cookie: await cookieFor(ws.member) }), taskParams(ws, inSession.id));
    expect((await asMember.json()).task.sessionId).toBe(session.id);
  });

  it("comes with what the open task shows of it, also when it ended, except for a client and on a task without a session", async () => {
    const ws = await createWorkspace();
    const claudeSessionId = crypto.randomUUID();
    const endedAt = new Date("2026-12-01T12:00:00.000Z");
    const session = await createSession(ws.project.id, ws.owner.id, { name: "Search", readSeq: 12, claudeSessionId, directory: "/repos/app", host: "laptop", endedAt });
    const inSession = await seedTask(ws.project.id, { sessionId: session.id });
    const loose = await seedTask(ws.project.id);
    const reading = async (user: Workspace["owner"], taskId: string) =>
      (await (await getTask(jsonRequest("/x", { cookie: await cookieFor(user) }), taskParams(ws, taskId))).json()).session;

    expect(await reading(ws.member, inSession.id)).toEqual({
      id: session.id,
      name: "Search",
      state: "ended",
      repositoryId: null,
      resumeCommand: `cd '/repos/app' && claude --resume ${claudeSessionId}`,
      lastSeenAt: session.lastSeenAt.toISOString(),
      endedAt: endedAt.toISOString(),
      readSeq: 12,
      since: inSession.sessionSince!.toISOString(),
    });
    expect(await reading(ws.member, loose.id)).toBeNull();
    expect(await reading(ws.client, inSession.id)).toBeNull();
  });

  it("cannot be found out by a client through the filter, who sees every task as a task without a session", async () => {
    const ws = await createWorkspace();
    const session = await createSession(ws.project.id, ws.owner.id);
    const inSession = await seedTask(ws.project.id, { sessionId: session.id });
    const loose = await seedTask(ws.project.id);
    const cookie = await cookieFor(ws.client);
    const list = async (query: string) => sessionsIn(await listTasks(jsonRequest(`/x?${query}`, { cookie }), listParams(ws)));

    expect(await list(`sessionId=${session.id}`)).toEqual([]);
    expect(await list("sessionId=none")).toEqual([[inSession.id, null], [loose.id, null]]);
  });

  it("is not told to a client who edits their own task", async () => {
    const ws = await createWorkspace();
    const session = await createSession(ws.project.id, ws.owner.id);
    const own = await seedTask(ws.project.id, { sessionId: session.id, createdBy: ws.client.id });
    const response = await patchTask(
      jsonRequest("/x", { method: "PATCH", cookie: await cookieFor(ws.client), body: { title: "Clearer" } }),
      taskParams(ws, own.id),
    );
    expect((await response.json()).task).toMatchObject({ title: "Clearer", sessionId: null });
  });

  it("cannot be set by a person in the app", async () => {
    const ws = await createWorkspace();
    const session = await createSession(ws.project.id, ws.owner.id);
    const task = await seedTask(ws.project.id);
    const cookie = await cookieFor(ws.owner);
    const created = await createTask(jsonRequest("/x", { method: "POST", cookie, body: { title: "By hand", sessionId: session.id } }), listParams(ws));
    const patched = await patchTask(jsonRequest("/x", { method: "PATCH", cookie, body: { title: "New", sessionId: session.id } }), taskParams(ws, task.id));
    expect([(await created.json()).task.sessionId, (await patched.json()).task.sessionId]).toEqual([null, null]);
  });
});
