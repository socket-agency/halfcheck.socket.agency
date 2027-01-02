import { describe, expect, it, vi } from "vitest";
import { asc, eq } from "drizzle-orm";
import { del } from "@vercel/blob";
import { db } from "@/db";
import { attachments, taskEvents, tasks } from "@/db/schema";
import {
  createTask as createTaskData,
  createTasks,
  deleteTask,
  findTaskAcrossProjects,
  getTask,
  listTasks,
  moveTask,
  updateTask,
} from "@/lib/data/tasks";
import * as tasksData from "@/lib/data/tasks";
import { EMPTY_FILTERS } from "@/lib/task-filters";
import { createFeature, createProject, createRepository, createSession, createTask, createWorkspace } from "../../helpers/factories";

const eventsFor = async (taskId: string) =>
  db.select().from(taskEvents).where(eq(taskEvents.taskId, taskId)).orderBy(asc(taskEvents.createdAt));

describe("listTasks", () => {
  it("scopes to a project or to an agency and skips deleted tasks", async () => {
    const ws = await createWorkspace();
    const second = await createProject(ws.agency.id);
    const elsewhere = await createWorkspace();
    const a = await createTask(ws.project.id, { title: "A" });
    const b = await createTask(second.id, { title: "B" });
    await createTask(elsewhere.project.id, { title: "C" });
    await createTask(ws.project.id, { title: "Deleted", isDeleted: true });

    expect((await listTasks({ projectId: ws.project.id }, EMPTY_FILTERS)).map((t) => t.id)).toEqual([a.id]);
    expect((await listTasks({ agencyId: ws.agency.id }, EMPTY_FILTERS)).map((t) => t.title).sort()).toEqual([
      "A",
      "B",
    ]);
    expect(b.projectId).toBe(second.id);
  });

  it("applies list filters, the unassigned sentinel, overdue and search in SQL", async () => {
    const { project, owner, client } = await createWorkspace();
    const yesterday = "2000-01-01";
    const t1 = await createTask(project.id, { title: "Fix API", status: "todo", priority: "high", assignedTo: owner.id, dueDate: yesterday });
    const t2 = await createTask(project.id, { title: "Copy", status: "done", priority: "low", assignedTo: client.id, team: "client", dueDate: yesterday });
    const t3 = await createTask(project.id, { title: "Later", description: "rest endpoints", status: "backlog", assignedTo: null });

    const ids = async (filters: Partial<typeof EMPTY_FILTERS>) =>
      (await listTasks({ projectId: project.id }, { ...EMPTY_FILTERS, ...filters })).map((t) => t.id);
    expect(await ids({ status: ["todo", "done"] })).toEqual([t1.id, t2.id]);
    expect(await ids({ priority: ["low"] })).toEqual([t2.id]);
    expect(await ids({ team: ["client"] })).toEqual([t2.id]);
    expect(await ids({ assignedTo: [owner.id] })).toEqual([t1.id]);
    expect(await ids({ assignedTo: ["none"] })).toEqual([t3.id]);
    expect(await ids({ assignedTo: [client.id, "none"] })).toEqual([t2.id, t3.id]);
    expect(await ids({ overdue: true })).toEqual([t1.id]);
    expect(await ids({ search: "REST" })).toEqual([t3.id]);
    expect(await ids({ search: "api" })).toEqual([t1.id]);
  });

  it("finds the tasks in review that still owe one of the named reviews", async () => {
    const { project } = await createWorkspace();
    const owesFable = await createTask(project.id, { status: "in_review", reviewsPassed: ["human", "opus"], position: 1000 });
    const owesAll = await createTask(project.id, { status: "in_review", position: 2000 });
    await createTask(project.id, { status: "in_review", reviewsPassed: ["human", "opus", "fable"] });
    await createTask(project.id, { status: "in_progress" });
    await createTask(project.id, { status: "to_deploy", reviewsPassed: ["human"] });

    const ids = async (reviewOwed: NonNullable<(typeof EMPTY_FILTERS)["reviewOwed"]>) =>
      (await listTasks({ projectId: project.id }, { ...EMPTY_FILTERS, reviewOwed })).map((t) => t.id);
    expect(await ids(["fable"])).toEqual([owesFable.id, owesAll.id]);
    expect(await ids(["opus"])).toEqual([owesAll.id]);
    expect(await ids(["human", "fable"])).toEqual([owesFable.id, owesAll.id]);
  });

  it("finds the tasks of the named repositories and the tasks without a repository, in a project and across an agency", async () => {
    const ws = await createWorkspace();
    const second = await createProject(ws.agency.id);
    const api = await createRepository(ws.project.id);
    const ios = await createRepository(second.id);
    const inApi = await createTask(ws.project.id, { repositoryId: api.id });
    const general = await createTask(ws.project.id);
    const inIos = await createTask(second.id, { repositoryId: ios.id });

    const ids = async (scope: Parameters<typeof listTasks>[0], repositoryId: NonNullable<(typeof EMPTY_FILTERS)["repositoryId"]>) =>
      (await listTasks(scope, { ...EMPTY_FILTERS, repositoryId })).map((t) => t.id);
    expect(await ids({ projectId: ws.project.id }, [api.id])).toEqual([inApi.id]);
    expect(await ids({ projectId: ws.project.id }, ["none"])).toEqual([general.id]);
    expect(await ids({ projectId: ws.project.id }, [api.id, "none"])).toEqual([inApi.id, general.id]);
    expect(await ids({ projectId: ws.project.id }, [ios.id])).toEqual([]);
    expect(await ids({ agencyId: ws.agency.id }, [api.id, ios.id])).toEqual([inApi.id, inIos.id]);
  });

  it("finds the tasks of the named features and the tasks without a feature, in a project and across an agency", async () => {
    const ws = await createWorkspace();
    const second = await createProject(ws.agency.id);
    const login = await createFeature(ws.project.id);
    const search = await createFeature(second.id);
    const inLogin = await createTask(ws.project.id, { featureId: login.id });
    const loose = await createTask(ws.project.id);
    const inSearch = await createTask(second.id, { featureId: search.id });

    const ids = async (scope: Parameters<typeof listTasks>[0], featureId: NonNullable<(typeof EMPTY_FILTERS)["featureId"]>) =>
      (await listTasks(scope, { ...EMPTY_FILTERS, featureId })).map((t) => t.id);
    expect(await ids({ projectId: ws.project.id }, [login.id])).toEqual([inLogin.id]);
    expect(await ids({ projectId: ws.project.id }, ["none"])).toEqual([loose.id]);
    expect(await ids({ projectId: ws.project.id }, [login.id, "none"])).toEqual([inLogin.id, loose.id]);
    expect(await ids({ projectId: ws.project.id }, [search.id])).toEqual([]);
    expect(await ids({ agencyId: ws.agency.id }, [login.id, search.id])).toEqual([inLogin.id, inSearch.id]);
  });

  it("sorts by the whitelisted fields with due dates nulls-last", async () => {
    const { project } = await createWorkspace();
    const late = await createTask(project.id, { dueDate: "2030-01-02", priority: "low" });
    const none = await createTask(project.id, { dueDate: null, priority: "urgent" });
    const soon = await createTask(project.id, { dueDate: "2030-01-01", priority: "high" });

    const order = async (sort: typeof EMPTY_FILTERS.sort, dir: "asc" | "desc") =>
      (await listTasks({ projectId: project.id }, { ...EMPTY_FILTERS, sort, order: dir })).map((t) => t.id);
    expect(await order("dueDate", "asc")).toEqual([soon.id, late.id, none.id]);
    expect(await order("dueDate", "desc")).toEqual([late.id, soon.id, none.id]);
    expect(await order("priority", "desc")).toEqual([none.id, soon.id, late.id]);
    expect(await order("position", "asc")).toEqual([late.id, none.id, soon.id]);
  });

  it("filters an agency-wide list by project", async () => {
    const ws = await createWorkspace();
    const second = await createProject(ws.agency.id);
    await createTask(ws.project.id);
    const b = await createTask(second.id);
    const list = await listTasks({ agencyId: ws.agency.id }, { ...EMPTY_FILTERS, projectId: [second.id] });
    expect(list.map((t) => t.id)).toEqual([b.id]);
  });
});

describe("createTask", () => {
  it("puts a new task above the first card of its column, per project, and logs task_created", async () => {
    const ws = await createWorkspace();
    const other = await createProject(ws.agency.id);
    await createTask(other.id, { status: "todo", position: 9000 });

    const first = await createTaskData(ws.project.id, { title: "One", status: "todo", priority: "medium" }, ws.owner.id, "person");
    const second = await createTaskData(ws.project.id, { title: "Two", status: "todo", priority: "medium" }, ws.owner.id, "person");
    const backlog = await createTaskData(ws.project.id, { title: "Three", status: "backlog", priority: "low" }, ws.owner.id, "person");
    expect([first.position, second.position, backlog.position]).toEqual([1000, 0, 1000]);
    expect(first.createdBy).toBe(ws.owner.id);

    const events = await eventsFor(first.id);
    expect(events).toEqual([
      expect.objectContaining({
        type: "task_created",
        actorId: ws.owner.id,
        newValue: expect.objectContaining({ status: "todo", priority: "medium" }),
      }),
    ]);
  });

  it("derives the team from the assignee unless told otherwise", async () => {
    const { project, owner, member, client } = await createWorkspace();
    const make = (input: Parameters<typeof createTaskData>[1]) => createTaskData(project.id, input, owner.id, "person");
    expect((await make({ title: "a", status: "backlog", priority: "medium", assignedTo: member.id })).team).toBe("agency");
    expect((await make({ title: "b", status: "backlog", priority: "medium", assignedTo: client.id })).team).toBe("client");
    expect((await make({ title: "c", status: "backlog", priority: "medium" })).team).toBe("agency");
    expect((await make({ title: "d", status: "backlog", priority: "medium", assignedTo: client.id, team: "agency" })).team).toBe("agency");
    expect((await make({ title: "e", status: "backlog", priority: "medium", team: "client" })).team).toBe("client");
  });
});

describe("getTask / updateTask", () => {
  it("reads only within the project and ignores deleted tasks", async () => {
    const ws = await createWorkspace();
    const other = await createProject(ws.agency.id);
    const task = await createTask(ws.project.id);
    const gone = await createTask(ws.project.id, { isDeleted: true });
    expect((await getTask(ws.project.id, task.id))?.id).toBe(task.id);
    expect(await getTask(other.id, task.id)).toBeNull();
    expect(await getTask(ws.project.id, gone.id)).toBeNull();
  });

  it("logs one event per changed field, hiding description bodies", async () => {
    const { project, owner, member } = await createWorkspace();
    const task = await createTask(project.id, { title: "Old", status: "todo", description: "before" });
    const updated = await updateTask(
      project.id,
      task.id,
      { title: "New", status: "in_progress", assignedTo: member.id, reviewerId: owner.id, description: "after", priority: "medium" },
      owner.id,
    );
    expect(updated).toMatchObject({ title: "New", status: "in_progress", assignedTo: member.id, reviewerId: owner.id });

    const events = await eventsFor(task.id);
    const byType = Object.fromEntries(events.map((e) => [e.type, e]));
    expect(Object.keys(byType).sort()).toEqual(
      ["assignee_changed", "description_changed", "reviewer_changed", "status_changed", "title_changed"].sort(),
    );
    expect(byType.status_changed).toMatchObject({ oldValue: "todo", newValue: "in_progress", actorId: owner.id });
    expect(byType.title_changed).toMatchObject({ oldValue: "Old", newValue: "New" });
    expect(byType.assignee_changed).toMatchObject({ oldValue: null, newValue: member.id });
    expect(byType.description_changed).toMatchObject({ oldValue: null, newValue: null });
  });

  it("re-derives the team when the assignee changes and no team is given", async () => {
    const { project, owner, client, member } = await createWorkspace();
    const task = await createTask(project.id, { team: "agency" });
    expect((await updateTask(project.id, task.id, { assignedTo: client.id }, owner.id))?.team).toBe("client");
    expect((await updateTask(project.id, task.id, { assignedTo: member.id, team: "client" }, owner.id))?.team).toBe("client");
    expect((await updateTask(project.id, task.id, { title: "x" }, owner.id))?.team).toBe("client");
  });

  it("goes above the first card of the new column when the status changes, and keeps the position otherwise", async () => {
    const { project, owner } = await createWorkspace();
    const first = await createTask(project.id, { status: "todo", position: 1000 });
    const second = await createTask(project.id, { status: "todo", position: 2000 });
    const moving = await createTask(project.id, { status: "backlog", position: 1500 });

    const moved = await updateTask(project.id, moving.id, { status: "todo" }, owner.id);
    expect(moved?.position).toBeLessThan(first.position);
    expect(second.position).toBe(2000);
    expect((await updateTask(project.id, moved!.id, { title: "renamed" }, owner.id))?.position).toBe(moved?.position);
    expect((await updateTask(project.id, first.id, { status: "todo" }, owner.id))?.position).toBe(first.position);
  });

  it("moves a task into the deploy column and finds it there by filter", async () => {
    const { project, owner } = await createWorkspace();
    const task = await createTask(project.id, { status: "in_review" });
    await createTask(project.id, { status: "done" });

    expect((await updateTask(project.id, task.id, { status: "to_deploy" }, owner.id))?.status).toBe("to_deploy");
    const waiting = await listTasks({ projectId: project.id }, { ...EMPTY_FILTERS, status: ["to_deploy"] });
    expect(waiting.map((t) => t.id)).toEqual([task.id]);
  });

  it("keeps the reason why a task in the deploy column is not live, and logs it", async () => {
    const { project, owner } = await createWorkspace();
    const task = await createTask(project.id, { status: "to_deploy" });

    const noted = await updateTask(project.id, task.id, { deployNote: "No access to the server" }, owner.id);
    expect(noted?.deployNote).toBe("No access to the server");
    expect(await eventsFor(task.id)).toEqual([
      expect.objectContaining({ type: "deploy_note_changed", oldValue: null, newValue: "No access to the server" }),
    ]);
    expect((await updateTask(project.id, task.id, { deployNote: "" }, owner.id))?.deployNote).toBeNull();
  });

  it("takes the reason together with the move into the deploy column", async () => {
    const { project, owner } = await createWorkspace();
    const task = await createTask(project.id, { status: "in_review" });
    const moved = await updateTask(project.id, task.id, { status: "to_deploy", deployNote: "Waiting for DNS" }, owner.id);
    expect(moved).toMatchObject({ status: "to_deploy", deployNote: "Waiting for DNS" });
  });

  it("refuses such a reason on a task that is not in the deploy column", async () => {
    const { project, owner } = await createWorkspace();
    const task = await createTask(project.id, { status: "in_review" });
    await expect(updateTask(project.id, task.id, { deployNote: "Too early" }, owner.id)).rejects.toMatchObject({
      code: "invalid",
    });
    await expect(
      updateTask(project.id, task.id, { status: "done", deployNote: "Too late" }, owner.id),
    ).rejects.toMatchObject({ code: "invalid" });
  });

  it("drops the reason when the task leaves the deploy column, with no activity line of its own", async () => {
    const { project, owner } = await createWorkspace();
    const byUpdate = await createTask(project.id, { status: "to_deploy", deployNote: "No access" });
    const byMove = await createTask(project.id, { status: "to_deploy", deployNote: "No access" });
    const staying = await createTask(project.id, { status: "to_deploy", deployNote: "No access" });

    expect((await updateTask(project.id, byUpdate.id, { status: "done" }, owner.id))?.deployNote).toBeNull();
    expect((await eventsFor(byUpdate.id)).map((event) => event.type)).toEqual(["status_changed"]);
    expect((await moveTask(project.id, byMove.id, { status: "in_review", afterId: null }, owner.id))?.task.deployNote).toBeNull();
    expect((await moveTask(project.id, staying.id, { status: "to_deploy", afterId: null }, owner.id))?.task.deployNote).toBe("No access");
  });

  it("records each review that a task in review has passed, and logs it", async () => {
    const { project, owner } = await createWorkspace();
    const task = await createTask(project.id, { status: "in_review" });
    expect(task.reviewsPassed).toEqual([]);

    const afterFable = await updateTask(project.id, task.id, { reviews: { fable: true } }, owner.id, { reviewsBy: "agent" });
    expect(afterFable?.reviewsPassed).toEqual(["fable"]);
    const afterHuman = await updateTask(project.id, task.id, { reviews: { human: true } }, owner.id, { reviewsBy: "person" });
    expect(afterHuman?.reviewsPassed).toEqual(["human", "fable"]);
    expect(await eventsFor(task.id)).toEqual([
      expect.objectContaining({ type: "review_changed", newValue: { review: "fable", passed: true }, metadata: { via: "agent" } }),
      expect.objectContaining({ type: "review_changed", newValue: { review: "human", passed: true }, metadata: { via: "person" } }),
    ]);
  });

  it("reopens a review, and logs nothing for a review that stays as it is", async () => {
    const { project, owner } = await createWorkspace();
    const task = await createTask(project.id, { status: "in_review", reviewsPassed: ["human", "opus"] });

    const reopened = await updateTask(project.id, task.id, { reviews: { opus: false, fable: false } }, owner.id, { reviewsBy: "agent" });
    expect(reopened?.reviewsPassed).toEqual(["human"]);
    expect(await eventsFor(task.id)).toEqual([
      expect.objectContaining({ type: "review_changed", newValue: { review: "opus", passed: false } }),
    ]);
  });

  it("takes a review together with the move into review", async () => {
    const { project, owner } = await createWorkspace();
    const task = await createTask(project.id, { status: "in_progress" });
    const moved = await updateTask(project.id, task.id, { status: "in_review", reviews: { human: true } }, owner.id, { reviewsBy: "person" });
    expect(moved).toMatchObject({ status: "in_review", reviewsPassed: ["human"] });
  });

  it("refuses a review on a task that is not in review", async () => {
    const { project, owner } = await createWorkspace();
    const early = await createTask(project.id, { status: "in_progress" });
    const inReview = await createTask(project.id, { status: "in_review" });
    await expect(updateTask(project.id, early.id, { reviews: { fable: true } }, owner.id, { reviewsBy: "agent" })).rejects.toMatchObject({
      code: "invalid",
    });
    await expect(
      updateTask(project.id, inReview.id, { status: "done", reviews: { fable: true } }, owner.id, { reviewsBy: "agent" }),
    ).rejects.toMatchObject({ code: "invalid" });
  });

  it("takes the Opus and Fable reviews only from an agent, and no review from a caller without a channel", async () => {
    const { project, owner } = await createWorkspace();
    const task = await createTask(project.id, { status: "in_review" });
    const refused = { code: "forbidden" };

    await expect(updateTask(project.id, task.id, { reviews: { opus: true } }, owner.id, { reviewsBy: "person" })).rejects.toMatchObject(refused);
    await expect(updateTask(project.id, task.id, { reviews: { human: true } }, owner.id)).rejects.toMatchObject(refused);
    await expect(
      moveTask(project.id, task.id, { status: "in_review", afterId: null, reviews: { fable: true } }, owner.id, { reviewsBy: "person" }),
    ).rejects.toMatchObject(refused);
    expect((await getTask(project.id, task.id))?.reviewsPassed).toEqual([]);
    expect(await eventsFor(task.id)).toEqual([]);

    const relayed = await updateTask(project.id, task.id, { reviews: { human: true } }, owner.id, { reviewsBy: "agent" });
    expect(relayed?.reviewsPassed).toEqual(["human"]);
  });

  it("forgets the reviews of a task that goes back to work, and keeps them on a task that moves on", async () => {
    const { project, owner } = await createWorkspace();
    const back = await createTask(project.id, { status: "in_review", reviewsPassed: ["human", "opus"] });
    const backByMove = await createTask(project.id, { status: "in_review", reviewsPassed: ["human"] });
    const onward = await createTask(project.id, { status: "in_review", reviewsPassed: ["human", "opus"] });
    const onwardByMove = await createTask(project.id, { status: "in_review", reviewsPassed: ["fable"] });

    expect((await updateTask(project.id, back.id, { status: "in_progress" }, owner.id))?.reviewsPassed).toEqual([]);
    expect((await eventsFor(back.id)).map((event) => [event.type, event.newValue])).toEqual([
      ["status_changed", "in_progress"],
      ["review_changed", { review: "human", passed: false }],
      ["review_changed", { review: "opus", passed: false }],
    ]);
    expect((await moveTask(project.id, backByMove.id, { status: "todo", afterId: null }, owner.id))?.task.reviewsPassed).toEqual([]);
    expect((await updateTask(project.id, onward.id, { status: "to_deploy" }, owner.id))?.reviewsPassed).toEqual(["human", "opus"]);
    expect((await moveTask(project.id, onwardByMove.id, { status: "done", afterId: null }, owner.id))?.task.reviewsPassed).toEqual(["fable"]);
  });

  it("returns null for a task outside the project and logs nothing", async () => {
    const ws = await createWorkspace();
    const other = await createProject(ws.agency.id);
    const task = await createTask(ws.project.id);
    expect(await updateTask(other.id, task.id, { title: "nope" }, ws.owner.id)).toBeNull();
    expect(await eventsFor(task.id)).toEqual([]);
  });
});

describe("deleteTask", () => {
  it("soft-deletes, logs, drops attachment rows and deletes their blobs", async () => {
    const { project, owner } = await createWorkspace();
    const task = await createTask(project.id);
    await db.insert(attachments).values([
      { taskId: task.id, uploadedBy: owner.id, url: "https://s.public.blob.vercel-storage.com/tasks/t/1.png", pathname: "tasks/t/1.png", filename: "1.png", contentType: "image/png", size: 1 },
      { taskId: task.id, uploadedBy: owner.id, url: "https://s.public.blob.vercel-storage.com/tasks/t/2.png", pathname: "tasks/t/2.png", filename: "2.png", contentType: "image/png", size: 1 },
    ]);

    const deleted = await deleteTask(project.id, task.id, owner.id);
    expect(deleted?.isDeleted).toBe(true);
    expect(deleted?.deletedAt).toBeInstanceOf(Date);
    expect(await db.select().from(attachments)).toEqual([]);
    expect(vi.mocked(del)).toHaveBeenCalledWith([
      "https://s.public.blob.vercel-storage.com/tasks/t/1.png",
      "https://s.public.blob.vercel-storage.com/tasks/t/2.png",
    ]);
    expect((await eventsFor(task.id)).map((e) => e.type)).toEqual(["task_deleted"]);
    expect(await deleteTask(project.id, task.id, owner.id)).toBeNull();
  });

  it("still succeeds when blob storage fails", async () => {
    const { project, owner } = await createWorkspace();
    const task = await createTask(project.id);
    await db.insert(attachments).values({ taskId: task.id, uploadedBy: owner.id, url: "https://s.public.blob.vercel-storage.com/tasks/t/1.png", pathname: "p", filename: "f", contentType: "image/png", size: 1 });
    vi.mocked(del).mockRejectedValueOnce(new Error("blob down"));
    expect((await deleteTask(project.id, task.id, owner.id))?.isDeleted).toBe(true);
  });
});

describe("moveTask", () => {
  it("takes a reason along into the deploy column and logs it", async () => {
    const { project, owner } = await createWorkspace();
    const task = await createTask(project.id, { status: "done" });
    const moved = await moveTask(project.id, task.id, { status: "to_deploy", afterId: null, deployNote: "No access" }, owner.id);
    expect(moved?.task).toMatchObject({ status: "to_deploy", deployNote: "No access" });
    expect(moved?.column).toEqual([expect.objectContaining({ id: task.id, deployNote: "No access" })]);
    expect((await eventsFor(task.id)).map((event) => event.type).sort()).toEqual(["deploy_note_changed", "status_changed"]);
  });

  it("takes reviews along into review and logs them", async () => {
    const { project, owner } = await createWorkspace();
    const task = await createTask(project.id, { status: "in_progress" });
    const moved = await moveTask(project.id, task.id, { status: "in_review", afterId: null, reviews: { opus: true, fable: true } }, owner.id, {
      reviewsBy: "agent",
    });
    expect(moved?.task).toMatchObject({ status: "in_review", reviewsPassed: ["opus", "fable"] });
    expect((await eventsFor(task.id)).map((event) => event.type).sort()).toEqual(["review_changed", "review_changed", "status_changed"]);
  });

  it("refuses reviews on the way into any other column", async () => {
    const { project, owner } = await createWorkspace();
    const task = await createTask(project.id, { status: "in_review" });
    await expect(
      moveTask(project.id, task.id, { status: "done", afterId: null, reviews: { fable: true } }, owner.id, { reviewsBy: "agent" }),
    ).rejects.toMatchObject({ code: "invalid" });
  });

  it("refuses a reason on the way into any other column", async () => {
    const { project, owner } = await createWorkspace();
    const task = await createTask(project.id, { status: "to_deploy" });
    await expect(
      moveTask(project.id, task.id, { status: "done", afterId: null, deployNote: "Too late" }, owner.id),
    ).rejects.toMatchObject({ code: "invalid" });
  });

  it("places the task after its anchor using the midpoint and returns the column", async () => {
    const { project, owner } = await createWorkspace();
    const a = await createTask(project.id, { status: "todo", position: 1000 });
    const b = await createTask(project.id, { status: "todo", position: 2000 });
    const c = await createTask(project.id, { status: "todo", position: 3000 });

    const result = await moveTask(project.id, c.id, { status: "todo", afterId: a.id }, owner.id);
    expect(result?.task.position).toBe(1500);
    expect(result?.column.map((t) => t.id)).toEqual([a.id, c.id, b.id]);
    expect(await eventsFor(c.id)).toEqual([]);
  });

  it("moves to the top with a null anchor and across columns with a status event", async () => {
    const { project, owner } = await createWorkspace();
    const a = await createTask(project.id, { status: "todo", position: 1000 });
    const d = await createTask(project.id, { status: "done", position: 1000 });

    const top = await moveTask(project.id, d.id, { status: "todo", afterId: null }, owner.id);
    expect(top?.task.status).toBe("todo");
    expect(top?.task.position).toBeLessThan(a.position);
    expect(top?.column.map((t) => t.id)).toEqual([d.id, a.id]);
    expect(await eventsFor(d.id)).toEqual([
      expect.objectContaining({ type: "status_changed", oldValue: "done", newValue: "todo", actorId: owner.id }),
    ]);
  });

  it("renumbers the column when the gap closes, leaving hidden tasks in order", async () => {
    const { project, owner } = await createWorkspace();
    const a = await createTask(project.id, { status: "todo", position: 1000 });
    const hidden = await createTask(project.id, { status: "todo", position: 1001 });
    const c = await createTask(project.id, { status: "todo", position: 5000 });

    const result = await moveTask(project.id, c.id, { status: "todo", afterId: a.id }, owner.id);
    expect(result?.column.map((t) => t.id)).toEqual([a.id, c.id, hidden.id]);
    const rows = result!.column.map((t) => t.position);
    expect(rows).toEqual([1000, 2000, 3000]);
    expect(result!.column[2].updatedAt).toEqual(hidden.updatedAt);
  });

  it("rejects anchors from another column or project", async () => {
    const ws = await createWorkspace();
    const other = await createProject(ws.agency.id);
    const a = await createTask(ws.project.id, { status: "todo" });
    const done = await createTask(ws.project.id, { status: "done" });
    const foreign = await createTask(other.id, { status: "todo" });
    await expect(moveTask(ws.project.id, a.id, { status: "todo", afterId: done.id }, ws.owner.id)).rejects.toMatchObject({ code: "invalid" });
    await expect(moveTask(ws.project.id, a.id, { status: "todo", afterId: foreign.id }, ws.owner.id)).rejects.toMatchObject({ code: "invalid" });
    await expect(moveTask(ws.project.id, a.id, { status: "todo", afterId: a.id }, ws.owner.id)).rejects.toMatchObject({ code: "invalid" });
    expect(await moveTask(other.id, a.id, { status: "todo", afterId: null }, ws.owner.id)).toBeNull();
  });
});

describe("assignee and reviewer validation", () => {
  it("rejects people who are not part of the project on create", async () => {
    const { project, owner, outsider } = await createWorkspace();
    const base = { title: "t", status: "backlog" as const, priority: "medium" as const };
    await expect(createTaskData(project.id, { ...base, assignedTo: outsider.id }, owner.id, "person")).rejects.toMatchObject({ code: "invalid" });
    await expect(createTaskData(project.id, { ...base, reviewerId: outsider.id }, owner.id, "person")).rejects.toMatchObject({ code: "invalid" });
    expect(await listTasks({ projectId: project.id }, EMPTY_FILTERS)).toEqual([]);
  });

  it("rejects people who are not part of the project on update, keeping the task untouched", async () => {
    const ws = await createWorkspace();
    const stranger = (await createWorkspace()).member;
    const task = await createTask(ws.project.id, { assignedTo: ws.member.id });
    await expect(updateTask(ws.project.id, task.id, { assignedTo: stranger.id }, ws.owner.id)).rejects.toMatchObject({ code: "invalid" });
    await expect(updateTask(ws.project.id, task.id, { reviewerId: ws.outsider.id }, ws.owner.id)).rejects.toMatchObject({ code: "invalid" });
    expect((await getTask(ws.project.id, task.id))?.assignedTo).toBe(ws.member.id);
    expect(await eventsFor(task.id)).toEqual([]);
  });

  it("accepts agency staff who are not on the project and clearing a field", async () => {
    const ws = await createWorkspace();
    const second = await createProject(ws.agency.id);
    const task = await createTaskData(second.id, { title: "t", status: "backlog", priority: "low", assignedTo: ws.member.id }, ws.owner.id, "person");
    expect(task.assignedTo).toBe(ws.member.id);
    expect((await updateTask(second.id, task.id, { assignedTo: null }, ws.owner.id))?.assignedTo).toBeNull();
  });
});

describe("updateTask guard", () => {
  it("re-checks the caller's right against the row inside the transaction", async () => {
    const { project, owner, client } = await createWorkspace();
    const task = await createTask(project.id, { status: "todo", createdBy: client.id });
    const guard = (row: { status: string }) => row.status === "backlog";
    await expect(updateTask(project.id, task.id, { title: "late" }, client.id, { guard })).rejects.toMatchObject({ code: "forbidden" });
    expect((await getTask(project.id, task.id))?.title).toBe(task.title);
    expect(await eventsFor(task.id)).toEqual([]);
    expect((await updateTask(project.id, task.id, { title: "ok" }, owner.id, { guard: () => true }))?.title).toBe("ok");
  });
});

describe("findTaskAcrossProjects", () => {
  it("finds a live task only inside the projects it is told about", async () => {
    const ws = await createWorkspace();
    const other = await createProject(ws.agency.id);
    const mine = await createTask(ws.project.id);
    const gone = await createTask(ws.project.id, { isDeleted: true });
    const elsewhere = await createTask(other.id);

    expect((await findTaskAcrossProjects([ws.project.id, other.id], mine.id))?.id).toBe(mine.id);
    expect((await findTaskAcrossProjects([ws.project.id, other.id], elsewhere.id))?.id).toBe(elsewhere.id);
    expect(await findTaskAcrossProjects([other.id], mine.id)).toBeNull();
    expect(await findTaskAcrossProjects([ws.project.id], gone.id)).toBeNull();
    expect(await findTaskAcrossProjects([], mine.id)).toBeNull();
  });
});

describe("locateTask", () => {
  it("returns the agency and project slugs for a task the user can reach", async () => {
    const ws = await createWorkspace();
    const task = await createTask(ws.project.id, { title: "Find me" });
    await expect(tasksData.locateTask(ws.client.id, task.id)).resolves.toEqual({
      agencySlug: ws.agency.slug,
      projectSlug: ws.project.slug,
    });
    await expect(tasksData.locateTask(ws.member.id, task.id)).resolves.toEqual({
      agencySlug: ws.agency.slug,
      projectSlug: ws.project.slug,
    });
  });

  it("lets agency staff reach projects they are not members of, but nobody else", async () => {
    const ws = await createWorkspace();
    const other = await createProject(ws.agency.id, { name: "Other", slug: "other" });
    const task = await createTask(other.id, { title: "Staff only" });
    await expect(tasksData.locateTask(ws.owner.id, task.id)).resolves.toEqual({
      agencySlug: ws.agency.slug,
      projectSlug: "other",
    });
    await expect(tasksData.locateTask(ws.client.id, task.id)).resolves.toBeNull();
    await expect(tasksData.locateTask(ws.outsider.id, task.id)).resolves.toBeNull();
  });

  it("ignores deleted tasks", async () => {
    const ws = await createWorkspace();
    const task = await createTask(ws.project.id, { title: "Gone", isDeleted: true });
    await expect(tasksData.locateTask(ws.owner.id, task.id)).resolves.toBeNull();
  });
});

describe("listTasks with an explicit project list", () => {
  it("returns tasks from those projects only, and nothing for an empty list", async () => {
    const ws = await createWorkspace();
    const other = await createProject(ws.agency.id);
    const mine = await createTask(ws.project.id, { title: "Mine" });
    await createTask(other.id, { title: "Theirs" });

    const listed = await listTasks({ projectIds: [ws.project.id] }, EMPTY_FILTERS);
    expect(listed.map((t) => t.id)).toEqual([mine.id]);
    await expect(listTasks({ projectIds: [] }, EMPTY_FILTERS)).resolves.toEqual([]);
  });
});

describe("who created a task", () => {
  it("records whether a person or an agent created the task", async () => {
    const { project, owner } = await createWorkspace();
    const input = { title: "New", status: "backlog", priority: "medium" } as const;
    expect((await createTaskData(project.id, input, owner.id, "person")).createdVia).toBe("person");
    expect((await createTaskData(project.id, input, owner.id, "agent")).createdVia).toBe("agent");
  });

  it("gives each task of one batch its own creation time, so that a batch does not stand out", async () => {
    const { project, owner } = await createWorkspace();
    const input = { status: "backlog", priority: "medium" } as const;
    const created = await tasksData.createTasks(
      project.id,
      [{ ...input, title: "One" }, { ...input, title: "Two" }, { ...input, title: "Three" }],
      owner.id,
      "agent",
    );
    const times = created.map((task) => task.createdAt.getTime());
    expect(new Set(times).size).toBe(3);
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });

  it("lists a person's task before an agent's task of the same priority, and a task of unknown origin between them", async () => {
    const { project } = await createWorkspace();
    const byAgent = await createTask(project.id, { priority: "high", createdVia: "agent", position: 1000 });
    const unknown = await createTask(project.id, { priority: "high", position: 2000 });
    const byPerson = await createTask(project.id, { priority: "high", createdVia: "person", position: 3000 });
    const urgentByAgent = await createTask(project.id, { priority: "urgent", createdVia: "agent", position: 4000 });

    const filters = { ...EMPTY_FILTERS, sort: "priority", order: "desc" } as const;
    const sorted = await listTasks({ projectId: project.id }, filters, { personFirst: true });
    expect(sorted.map((task) => task.id)).toEqual([urgentByAgent.id, byPerson.id, unknown.id, byAgent.id]);
  });
});

describe("the repository of a task", () => {
  const input = { title: "Fix login", status: "todo", priority: "medium" } as const;

  it("is stored when the task is created, and is empty unless given", async () => {
    const { project, owner } = await createWorkspace();
    const api = await createRepository(project.id);
    const [inApi, general] = await createTasks(project.id, [{ ...input, repositoryId: api.id }, input], owner.id, "person");
    expect([inApi.repositoryId, general.repositoryId]).toEqual([api.id, null]);
    expect((await eventsFor(inApi.id))[0].newValue).toMatchObject({ repositoryId: api.id });
  });

  it("can be changed and cleared, and each change is logged", async () => {
    const { project, owner } = await createWorkspace();
    const api = await createRepository(project.id);
    const ios = await createRepository(project.id);
    const task = await createTask(project.id, { repositoryId: api.id });

    expect((await updateTask(project.id, task.id, { repositoryId: ios.id }, owner.id))?.repositoryId).toBe(ios.id);
    expect((await updateTask(project.id, task.id, { title: "Renamed" }, owner.id))?.repositoryId).toBe(ios.id);
    expect((await updateTask(project.id, task.id, { repositoryId: null }, owner.id))?.repositoryId).toBeNull();

    const changes = (await eventsFor(task.id)).filter((event) => event.type === "repository_changed");
    expect(changes.map((event) => [event.oldValue, event.newValue])).toEqual([
      [api.id, ios.id],
      [ios.id, null],
    ]);
  });

  it("must be a repository of the task's own project", async () => {
    const ws = await createWorkspace();
    const foreign = await createRepository((await createProject(ws.agency.id)).id);
    const task = await createTask(ws.project.id);

    await expect(createTaskData(ws.project.id, { ...input, repositoryId: foreign.id }, ws.owner.id, "person")).rejects.toMatchObject({ code: "invalid" });
    await expect(createTasks(ws.project.id, [input, { ...input, repositoryId: foreign.id }], ws.owner.id, "agent")).rejects.toMatchObject({ code: "invalid" });
    await expect(updateTask(ws.project.id, task.id, { repositoryId: foreign.id }, ws.owner.id)).rejects.toMatchObject({ code: "invalid" });
    expect(await listTasks({ projectId: ws.project.id }, EMPTY_FILTERS)).toEqual([expect.objectContaining({ id: task.id, repositoryId: null })]);
  });
});

describe("the feature of a task", () => {
  const input = { title: "Fix login", status: "todo", priority: "medium" } as const;

  it("is stored when the task is created, and is empty unless given", async () => {
    const { project, owner } = await createWorkspace();
    const login = await createFeature(project.id);
    const [inLogin, loose] = await createTasks(project.id, [{ ...input, featureId: login.id }, input], owner.id, "person");
    expect([inLogin.featureId, loose.featureId]).toEqual([login.id, null]);
    expect((await eventsFor(inLogin.id))[0].newValue).toMatchObject({ featureId: login.id });
  });

  it("can be changed and cleared, and each change is logged", async () => {
    const { project, owner } = await createWorkspace();
    const login = await createFeature(project.id);
    const search = await createFeature(project.id);
    const task = await createTask(project.id, { featureId: login.id });

    expect((await updateTask(project.id, task.id, { featureId: search.id }, owner.id))?.featureId).toBe(search.id);
    expect((await updateTask(project.id, task.id, { title: "Renamed" }, owner.id))?.featureId).toBe(search.id);
    expect((await updateTask(project.id, task.id, { featureId: null }, owner.id))?.featureId).toBeNull();

    const changes = (await eventsFor(task.id)).filter((event) => event.type === "feature_changed");
    expect(changes.map((event) => [event.oldValue, event.newValue])).toEqual([
      [login.id, search.id],
      [search.id, null],
    ]);
  });

  it("must be a feature of the task's own project", async () => {
    const ws = await createWorkspace();
    const foreign = await createFeature((await createProject(ws.agency.id)).id);
    const task = await createTask(ws.project.id);

    await expect(createTaskData(ws.project.id, { ...input, featureId: foreign.id }, ws.owner.id, "person")).rejects.toMatchObject({ code: "invalid" });
    await expect(createTasks(ws.project.id, [input, { ...input, featureId: foreign.id }], ws.owner.id, "agent")).rejects.toMatchObject({ code: "invalid" });
    await expect(updateTask(ws.project.id, task.id, { featureId: foreign.id }, ws.owner.id)).rejects.toMatchObject({ code: "invalid" });
    expect(await listTasks({ projectId: ws.project.id }, EMPTY_FILTERS)).toEqual([expect.objectContaining({ id: task.id, featureId: null })]);
  });

  it("cannot be set to a finished feature", async () => {
    const { project, owner } = await createWorkspace();
    const finished = await createFeature(project.id, { finishedAt: new Date() });
    const task = await createTask(project.id);
    const refusal = { code: "invalid", message: "That feature is finished; reopen it first" };

    await expect(createTaskData(project.id, { ...input, featureId: finished.id }, owner.id, "person")).rejects.toMatchObject(refusal);
    await expect(updateTask(project.id, task.id, { featureId: finished.id }, owner.id)).rejects.toMatchObject(refusal);
    expect((await getTask(project.id, task.id))?.featureId).toBeNull();
  });

  it("stays when it is finished, and the task can still be edited, also when the edit repeats the feature", async () => {
    const { project, owner } = await createWorkspace();
    const finished = await createFeature(project.id, { finishedAt: new Date() });
    const task = await createTask(project.id, { featureId: finished.id });

    expect(await updateTask(project.id, task.id, { title: "Renamed" }, owner.id)).toMatchObject({ title: "Renamed", featureId: finished.id });
    expect(await updateTask(project.id, task.id, { title: "Again", featureId: finished.id }, owner.id)).toMatchObject({ title: "Again", featureId: finished.id });
    expect(await updateTask(project.id, task.id, { featureId: null }, owner.id)).toMatchObject({ featureId: null });
  });
});

describe("the session of a task", () => {
  const input = { title: "Fix login", status: "todo", priority: "medium" } as const;

  it("is stored when the task is created, and is empty unless given", async () => {
    const { project, owner } = await createWorkspace();
    const session = await createSession(project.id, owner.id);
    const [inSession, loose] = await createTasks(project.id, [{ ...input, sessionId: session.id }, input], owner.id, "agent");
    expect([inSession.sessionId, loose.sessionId]).toEqual([session.id, null]);
  });

  it("is replaced by a new session and can be cleared, and each change is logged", async () => {
    const { project, owner } = await createWorkspace();
    const first = await createSession(project.id, owner.id);
    const second = await createSession(project.id, owner.id);
    const task = await createTask(project.id, { sessionId: first.id });

    expect((await updateTask(project.id, task.id, { sessionId: second.id }, owner.id))?.sessionId).toBe(second.id);
    expect((await updateTask(project.id, task.id, { title: "Renamed" }, owner.id))?.sessionId).toBe(second.id);
    expect((await updateTask(project.id, task.id, { sessionId: null }, owner.id))?.sessionId).toBeNull();

    const changes = (await eventsFor(task.id)).filter((event) => event.type === "session_changed");
    expect(changes.map((event) => [event.oldValue, event.newValue])).toEqual([
      [first.id, second.id],
      [second.id, null],
    ]);
  });

  it("is stored with the time at which the task joined it, for as long as the task stays in it", async () => {
    const { project, owner } = await createWorkspace();
    const [first, second] = [await createSession(project.id, owner.id), await createSession(project.id, owner.id)];
    const [inSession, loose] = await createTasks(project.id, [{ ...input, sessionId: first.id }, input], owner.id, "agent");
    expect(inSession.sessionSince).toBeInstanceOf(Date);
    expect(loose.sessionSince).toBeNull();

    const joined = new Date("2026-10-01T12:00:00.000Z");
    await db.update(tasks).set({ sessionSince: joined }).where(eq(tasks.id, inSession.id));
    const sinceAfter = async (update: object) => (await updateTask(project.id, inSession.id, update, owner.id))?.sessionSince;
    expect(await sinceAfter({ title: "Renamed" })).toEqual(joined);
    expect(await sinceAfter({ sessionId: first.id })).toEqual(joined);
    expect((await sinceAfter({ sessionId: second.id }))?.getTime()).toBeGreaterThan(joined.getTime());
    expect(await sinceAfter({ sessionId: null })).toBeNull();
  });

  it("may be a session that has ended", async () => {
    const { project, owner } = await createWorkspace();
    const ended = await createSession(project.id, owner.id, { endedAt: new Date() });
    const task = await createTask(project.id);
    expect((await updateTask(project.id, task.id, { sessionId: ended.id }, owner.id))?.sessionId).toBe(ended.id);
  });

  it("must be a session of the task's own project", async () => {
    const ws = await createWorkspace();
    const foreign = await createSession((await createProject(ws.agency.id)).id, ws.owner.id);
    const task = await createTask(ws.project.id);

    await expect(createTasks(ws.project.id, [input, { ...input, sessionId: foreign.id }], ws.owner.id, "agent")).rejects.toMatchObject({ code: "invalid" });
    await expect(updateTask(ws.project.id, task.id, { sessionId: foreign.id }, ws.owner.id)).rejects.toMatchObject({ code: "invalid" });
    expect(await listTasks({ projectId: ws.project.id }, EMPTY_FILTERS)).toEqual([expect.objectContaining({ id: task.id, sessionId: null })]);
  });

  it("filters the list, with none meaning a task without a session", async () => {
    const { project, owner } = await createWorkspace();
    const [search, login] = [await createSession(project.id, owner.id), await createSession(project.id, owner.id)];
    const inSearch = await createTask(project.id, { sessionId: search.id });
    await createTask(project.id, { sessionId: login.id });
    const loose = await createTask(project.id);
    const ids = async (sessionId: string[]) =>
      (await listTasks({ projectId: project.id }, { ...EMPTY_FILTERS, sessionId })).map((task) => task.id);

    expect(await ids([search.id])).toEqual([inSearch.id]);
    expect(await ids(["none"])).toEqual([loose.id]);
    expect(await ids([search.id, "none"])).toEqual([inSearch.id, loose.id]);
  });
});
