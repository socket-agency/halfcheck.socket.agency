import { describe, expect, it } from "vitest";
import { getBoardSummary } from "@/lib/data/summary";
import { createProject, createTask, createWorkspace } from "../../helpers/factories";

const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);

describe("getBoardSummary", () => {
  it("aggregates one project: counts, overdue, completion and assignee breakdown", async () => {
    const { project, owner, client } = await createWorkspace();
    await createTask(project.id, { status: "done", priority: "high", assignedTo: owner.id, title: "Done 1" });
    await createTask(project.id, { status: "done", priority: "low", assignedTo: owner.id, title: "Done 2" });
    await createTask(project.id, { status: "todo", priority: "high", team: "client", assignedTo: client.id, dueDate: "2000-01-01" });
    await createTask(project.id, { status: "in_progress", priority: "urgent", dueDate: "2000-01-01" });
    await createTask(project.id, { status: "done", dueDate: "2000-01-01", isDeleted: true });

    const summary = await getBoardSummary({ projectId: project.id });
    expect(summary).toMatchObject({
      total: 4,
      done: 2,
      completionRate: 50,
      overdue: 2,
      byStatus: { done: 2, todo: 1, in_progress: 1 },
      byPriority: { high: 2, low: 1, urgent: 1 },
      byTeam: { agency: 3, client: 1 },
    });
    expect(summary.byAssignedTo).toEqual(
      expect.arrayContaining([
        { userId: owner.id, name: "Owner", count: 2 },
        { userId: client.id, name: "Client", count: 1 },
        { userId: null, name: null, count: 1 },
      ]),
    );
    expect(summary.recentlyCompleted.map((t) => t.title).sort()).toEqual(["Done 1", "Done 2"]);
    expect(summary.byProject).toBeUndefined();
  });

  it("counts a task that waits for deployment as open work, not as done", async () => {
    const { project } = await createWorkspace();
    await createTask(project.id, { status: "done" });
    await createTask(project.id, { status: "to_deploy", dueDate: "2000-01-01" });

    expect(await getBoardSummary({ projectId: project.id })).toMatchObject({
      total: 2,
      done: 1,
      completionRate: 50,
      overdue: 1,
      byStatus: { done: 1, to_deploy: 1 },
    });
  });

  it("aggregates an agency with a per-project breakdown", async () => {
    const ws = await createWorkspace();
    const second = await createProject(ws.agency.id, { name: "Second" });
    const elsewhere = await createWorkspace();
    await createTask(ws.project.id, { status: "done" });
    await createTask(second.id, { status: "todo", dueDate: "2000-01-01" });
    await createTask(second.id, { status: "backlog" });
    await createTask(elsewhere.project.id, { status: "todo" });

    const summary = await getBoardSummary({ agencyId: ws.agency.id });
    expect(summary.total).toBe(3);
    expect(summary.byProject).toEqual([
      { id: ws.project.id, name: ws.project.name, slug: ws.project.slug, total: 1, done: 1, overdue: 0 },
      { id: second.id, name: "Second", slug: second.slug, total: 2, done: 0, overdue: 1 },
    ]);
  });

  it("flags stale tasks by age and scores the board", async () => {
    const { project } = await createWorkspace();
    await createTask(project.id, { status: "todo", title: "fresh", updatedAt: daysAgo(1) });
    await createTask(project.id, { status: "todo", title: "aging", updatedAt: daysAgo(8) });
    await createTask(project.id, { status: "in_review", title: "stale", updatedAt: daysAgo(15) });
    await createTask(project.id, { status: "backlog", title: "abandoned", updatedAt: daysAgo(40) });
    await createTask(project.id, { status: "done", title: "old but done", updatedAt: daysAgo(90) });

    const summary = await getBoardSummary({ projectId: project.id });
    expect(summary.staleTasks.map((t) => [t.title, t.stalenessLevel])).toEqual([
      ["abandoned", "abandoned"],
      ["stale", "stale"],
      ["aging", "aging"],
    ]);
    expect(summary.staleTasks[0].daysSinceUpdate).toBeGreaterThanOrEqual(40);
    // (5 + 3 + 1) / (4 active * 5) = 45%
    expect(summary.stalenessScore).toBe(45);
  });

  it("is all zeros for an empty scope", async () => {
    const { project } = await createWorkspace();
    const summary = await getBoardSummary({ projectId: project.id });
    expect(summary).toMatchObject({ total: 0, done: 0, completionRate: 0, overdue: 0, stalenessScore: 0 });
    expect(summary.byAssignedTo).toEqual([]);
    expect(summary.staleTasks).toEqual([]);
  });
});

describe("getBoardSummary with an explicit project list", () => {
  it("counts only those projects and breaks down only those projects", async () => {
    const ws = await createWorkspace();
    const other = await createProject(ws.agency.id, { name: "Other" });
    await createTask(ws.project.id, { title: "Mine", status: "done" });
    await createTask(other.id, { title: "Theirs" });
    await createTask(other.id, { title: "Theirs too", status: "done" });

    const summary = await getBoardSummary({ projectIds: [ws.project.id] });
    expect(summary.total).toBe(1);
    expect(summary.done).toBe(1);
    expect(summary.recentlyCompleted.map((t) => t.title)).toEqual(["Mine"]);
    expect(summary.byProject?.map((p) => p.id)).toEqual([ws.project.id]);
  });

  it("is empty for an empty project list", async () => {
    const ws = await createWorkspace();
    await createTask(ws.project.id, { title: "Hidden" });
    const summary = await getBoardSummary({ projectIds: [] });
    expect(summary.total).toBe(0);
    expect(summary.byProject).toEqual([]);
  });
});
