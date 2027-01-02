import { describe, expect, it } from "vitest";
import { GET as allTasks } from "@/app/api/[agencySlug]/all-tasks/route";
import { addProjectMember, createProject, createSession, createTask, createUser, createWorkspace } from "../../helpers/factories";
import { jsonRequest } from "../../helpers/request";
import { cookieFor } from "../../helpers/session";

type Workspace = Awaited<ReturnType<typeof createWorkspace>>;
const params = (ws: Workspace) => ({ params: Promise.resolve({ agencySlug: ws.agency.slug }) });

describe("GET /api/[agencySlug]/all-tasks", () => {
  it("lists live tasks across the agency's projects with the projects to label them", async () => {
    const ws = await createWorkspace();
    const second = await createProject(ws.agency.id, { name: "Second" });
    const elsewhere = await createWorkspace();
    const a = await createTask(ws.project.id, { title: "A" });
    const b = await createTask(second.id, { title: "B" });
    await createTask(elsewhere.project.id, { title: "C" });
    await createTask(ws.project.id, { isDeleted: true });

    const response = await allTasks(jsonRequest("/x", { cookie: await cookieFor(ws.member) }), params(ws));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.tasks.map((t: { id: string }) => t.id)).toEqual([a.id, b.id]);
    expect(body.projects).toEqual([
      expect.objectContaining({ id: ws.project.id, slug: ws.project.slug }),
      expect.objectContaining({ id: second.id, name: "Second" }),
    ]);
  });

  it("applies filters and sorting from the query string", async () => {
    const ws = await createWorkspace();
    const second = await createProject(ws.agency.id);
    const late = await createTask(ws.project.id, { dueDate: "2030-02-01", priority: "low" });
    const soon = await createTask(second.id, { dueDate: "2030-01-01", priority: "urgent" });
    await createTask(ws.project.id, { dueDate: null, status: "done" });
    const cookie = await cookieFor(ws.owner);
    const ids = async (query: string) =>
      (await (await allTasks(jsonRequest(`/x?${query}`, { cookie }), params(ws))).json()).tasks.map((t: { id: string }) => t.id);

    expect(await ids("sort=dueDate&order=asc")).toEqual([soon.id, late.id, expect.any(String)]);
    expect(await ids("sort=priority&order=desc")).toEqual([soon.id, expect.any(String), late.id]);
    expect(await ids(`projectId=${second.id}`)).toEqual([soon.id]);
    expect(await ids("status=done")).toHaveLength(1);
    expect(await ids("sort=password")).toHaveLength(3);
  });

  it("gives a project manager from outside the agency team only their own projects, as the page does", async () => {
    const ws = await createWorkspace();
    const clientOf = await createProject(ws.agency.id, { name: "Client of" });
    const hidden = await createProject(ws.agency.id, { name: "Hidden" });
    const manager = await createUser();
    await addProjectMember(ws.project.id, manager.id, "manager");
    await addProjectMember(clientOf.id, manager.id, "client");
    const managed = await createTask(ws.project.id, { createdVia: "agent", status: "in_review", reviewsPassed: ["opus"] });
    const seenAsClient = await createTask(clientOf.id, { createdVia: "agent", status: "in_review", reviewsPassed: ["opus"] });
    await createTask(hidden.id);
    const cookie = await cookieFor(manager);

    const response = await allTasks(jsonRequest("/x", { cookie }), params(ws));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.tasks).toEqual([
      expect.objectContaining({ id: managed.id, createdVia: "agent", reviewsPassed: ["opus"] }),
      expect.objectContaining({ id: seenAsClient.id, createdVia: null, reviewsPassed: [] }),
    ]);
    expect(body.projects.map((project: { id: string }) => project.id).sort()).toEqual([ws.project.id, clientOf.id].sort());

    const owedToOpus = await allTasks(jsonRequest("/x?reviewOwed=opus", { cookie }), params(ws));
    expect((await owedToOpus.json()).tasks.map((task: { id: string }) => task.id)).not.toContain(managed.id);
  });

  it("shows a session only on the projects where the person is more than a client, and its filter does not give it away", async () => {
    const ws = await createWorkspace();
    const clientOf = await createProject(ws.agency.id, { name: "Client of" });
    const manager = await createUser();
    await addProjectMember(ws.project.id, manager.id, "manager");
    await addProjectMember(clientOf.id, manager.id, "client");
    const [shown, hidden] = [await createSession(ws.project.id, ws.owner.id), await createSession(clientOf.id, ws.owner.id)];
    const managed = await createTask(ws.project.id, { sessionId: shown.id });
    const seenAsClient = await createTask(clientOf.id, { sessionId: hidden.id });
    const cookie = await cookieFor(manager);
    const list = async (query: string) =>
      (await (await allTasks(jsonRequest(`/x${query}`, { cookie }), params(ws))).json()).tasks.map((task: { id: string; sessionId: unknown }) => [task.id, task.sessionId]);

    expect(await list("")).toEqual([[managed.id, shown.id], [seenAsClient.id, null]]);
    expect(await list(`?sessionId=${shown.id},${hidden.id}`)).toEqual([[managed.id, shown.id]]);
    expect(await list("?sessionId=none")).toEqual([[seenAsClient.id, null]]);
  });

  it("is closed to clients, strangers and visitors", async () => {
    const ws = await createWorkspace();
    expect((await allTasks(jsonRequest("/x", { cookie: await cookieFor(ws.client) }), params(ws))).status).toBe(403);
    expect((await allTasks(jsonRequest("/x", { cookie: await cookieFor(ws.outsider) }), params(ws))).status).toBe(404);
    expect((await allTasks(jsonRequest("/x"), params(ws))).status).toBe(401);
  });
});
