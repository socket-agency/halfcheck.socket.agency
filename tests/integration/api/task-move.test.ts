import { describe, expect, it } from "vitest";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { projectMembers, taskEvents, tasks } from "@/db/schema";
import { PATCH as move } from "@/app/api/[agencySlug]/[projectSlug]/tasks/[id]/move/route";
import { createProject, createTask, createUser, createWorkspace } from "../../helpers/factories";
import { jsonRequest } from "../../helpers/request";
import { cookieFor } from "../../helpers/session";

type Workspace = Awaited<ReturnType<typeof createWorkspace>>;
const params = (ws: Workspace, id: string) => ({ params: Promise.resolve({ agencySlug: ws.agency.slug, projectSlug: ws.project.slug, id }) });

describe("PATCH /api/[agencySlug]/[projectSlug]/tasks/[id]/move", () => {
  it("moves a task after its anchor and returns the whole column", async () => {
    const ws = await createWorkspace();
    const a = await createTask(ws.project.id, { status: "todo", position: 1000 });
    const b = await createTask(ws.project.id, { status: "todo", position: 2000 });
    const c = await createTask(ws.project.id, { status: "done", position: 1000 });

    const response = await move(
      jsonRequest("/x", { method: "PATCH", cookie: await cookieFor(ws.member), body: { status: "todo", afterId: a.id } }),
      params(ws, c.id),
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.task).toMatchObject({ id: c.id, status: "todo", position: 1500 });
    expect(body.column.map((t: { id: string }) => t.id)).toEqual([a.id, c.id, b.id]);
    const events = await db.select().from(taskEvents).where(eq(taskEvents.taskId, c.id)).orderBy(asc(taskEvents.seq));
    expect(events).toEqual([expect.objectContaining({ type: "status_changed", oldValue: "done", newValue: "todo", actorId: ws.member.id })]);
  });

  it("lets contributors reorder but refuses clients", async () => {
    const ws = await createWorkspace();
    const freelancer = await createUser();
    await db.insert(projectMembers).values({ projectId: ws.project.id, userId: freelancer.id, role: "contributor" });
    const task = await createTask(ws.project.id, { status: "todo", createdBy: ws.client.id });
    const attempt = async (user: typeof ws.owner) =>
      move(jsonRequest("/x", { method: "PATCH", cookie: await cookieFor(user), body: { status: "done", afterId: null } }), params(ws, task.id));
    expect((await attempt(ws.client)).status).toBe(403);
    expect((await attempt(freelancer)).status).toBe(200);
    expect((await db.select().from(tasks).where(eq(tasks.id, task.id)))[0].status).toBe("done");
  });

  it("rejects anchors outside the target column or project, bad bodies and unknown tasks", async () => {
    const ws = await createWorkspace();
    const other = await createProject(ws.agency.id);
    const task = await createTask(ws.project.id, { status: "todo" });
    const done = await createTask(ws.project.id, { status: "done" });
    const foreign = await createTask(other.id, { status: "todo" });
    const cookie = await cookieFor(ws.owner);
    const attempt = (id: string, body: unknown) => move(jsonRequest("/x", { method: "PATCH", cookie, body }), params(ws, id));

    expect((await attempt(task.id, { status: "todo", afterId: done.id })).status).toBe(400);
    expect((await attempt(task.id, { status: "todo", afterId: foreign.id })).status).toBe(400);
    expect((await attempt(task.id, { status: "todo", afterId: task.id })).status).toBe(400);
    expect((await attempt(task.id, { status: "nowhere", afterId: null })).status).toBe(400);
    expect((await attempt(task.id, { status: "todo" })).status).toBe(400);
    expect((await attempt("00000000-0000-4000-a000-000000000000", { status: "todo", afterId: null })).status).toBe(404);
    expect((await db.select().from(tasks).where(eq(tasks.id, task.id)))[0].position).toBe(task.position);
  });

  it("takes the human review along from a person, and refuses the Opus and Fable reviews", async () => {
    const ws = await createWorkspace();
    const task = await createTask(ws.project.id, { status: "in_progress" });
    const send = async (reviews: Record<string, boolean>) =>
      move(
        jsonRequest("/x", { method: "PATCH", cookie: await cookieFor(ws.owner), body: { status: "in_review", afterId: null, reviews } }),
        params(ws, task.id),
      );

    expect((await send({ opus: true })).status).toBe(403);
    expect((await send({ human: true, fable: true })).status).toBe(403);
    expect((await db.select().from(tasks).where(eq(tasks.id, task.id)))[0]).toMatchObject({ status: "in_progress", reviewsPassed: [] });
    const moved = await send({ human: true });
    expect(moved.status).toBe(200);
    expect((await moved.json()).task).toMatchObject({ status: "in_review", reviewsPassed: ["human"] });
  });
});
