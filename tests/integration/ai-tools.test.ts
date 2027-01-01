import { describe, expect, it } from "vitest";
import type { ChatContext } from "@/lib/ai/context";
import { getTools } from "@/lib/ai/tools";
import type { EffectiveRole } from "@/lib/permissions";
import { createTask, createWorkspace } from "../helpers/factories";

type Workspace = Awaited<ReturnType<typeof createWorkspace>>;

const contextFor = (ws: Workspace, user: Workspace["owner"], role: EffectiveRole): ChatContext => ({
  userId: user.id,
  agency: ws.agency,
  agencyRole: role === "owner" || role === "member" ? role : null,
  role,
  project: null,
  projects: [{ ...ws.project, role, formerSlugs: [] }],
});

const run = (tool: unknown, input: Record<string, unknown>) =>
  (tool as { execute: (input: Record<string, unknown>, options: unknown) => Promise<unknown> }).execute(input, {
    toolCallId: "t",
    messages: [],
  });

describe("the assistant and the review checks", () => {
  it("shows a client the human review only", async () => {
    const ws = await createWorkspace();
    const task = await createTask(ws.project.id, { status: "in_review", reviewsPassed: ["human", "opus"] });

    const asClient = getTools(contextFor(ws, ws.client, "client"));
    expect(await run(asClient.getTask, { taskId: task.id })).toMatchObject({ id: task.id, reviewsPassed: ["human"] });
    expect(await run(asClient.listTasks, { status: "in_review" })).toEqual([expect.objectContaining({ id: task.id, reviewsOwed: [] })]);
    expect(await run(asClient.listTasks, { reviewOwed: "fable" })).toEqual([]);

    const asMember = getTools(contextFor(ws, ws.member, "member"));
    expect(await run(asMember.getTask, { taskId: task.id })).toMatchObject({ reviewsPassed: ["human", "opus"] });
    expect(await run(asMember.listTasks, { reviewOwed: "fable" })).toEqual([expect.objectContaining({ id: task.id, reviewsOwed: ["fable"] })]);
  });
});

describe("the assistant and work that is approved but not live", () => {
  it("counts and lists tasks in To Deploy in the progress report, each with its reason", async () => {
    const ws = await createWorkspace();
    await createTask(ws.project.id, { status: "done" });
    await createTask(ws.project.id, { status: "in_progress" });
    const waiting = await createTask(ws.project.id, { status: "to_deploy", deployNote: "Ships with the next release" });

    const tools = getTools(contextFor(ws, ws.owner, "owner"));
    expect(await run(tools.generateReport, { format: "brief" })).toMatchObject({ total: 3, completed: 1, inProgress: 1, toDeploy: 1 });
    expect(await run(tools.generateReport, { format: "detailed" })).toMatchObject({
      toDeploy: [expect.objectContaining({ id: waiting.id, deployNote: "Ships with the next release" })],
    });
  });

  it("gives the reason with each task in To Deploy that it lists", async () => {
    const ws = await createWorkspace();
    const waiting = await createTask(ws.project.id, { status: "to_deploy", deployNote: "Ships with the next release" });

    const tools = getTools(contextFor(ws, ws.owner, "owner"));
    expect(await run(tools.listTasks, { status: "to_deploy" })).toEqual([
      expect.objectContaining({ id: waiting.id, deployNote: "Ships with the next release" }),
    ]);
  });
});

describe("the assistant and who created a task", () => {
  it("marks a task that it creates for a person in chat as created by that person", async () => {
    const ws = await createWorkspace();
    const tools = getTools(contextFor(ws, ws.owner, "owner"));
    const result = (await run(tools.createTask, { title: "Asked for in chat" })) as { created: { id: string } };
    expect(await run(tools.getTask, { taskId: result.created.id })).toMatchObject({ createdVia: "person" });
  });

  it("tells a client neither who created a task nor lets the order show it", async () => {
    const ws = await createWorkspace();
    const byAgent = await createTask(ws.project.id, { priority: "high", createdVia: "agent", position: 1000 });
    const byPerson = await createTask(ws.project.id, { priority: "high", createdVia: "person", position: 2000 });
    const tools = getTools(contextFor(ws, ws.client, "client"));

    const sorted = (await run(tools.listTasks, { sort: "priority", order: "desc" })) as { id: string; createdVia: unknown }[];
    expect(sorted.map((task) => task.id)).toEqual([byAgent.id, byPerson.id]);
    expect(sorted.map((task) => task.createdVia)).toEqual([null, null]);
    expect(await run(tools.getTask, { taskId: byAgent.id })).toMatchObject({ createdVia: null });
  });

  it("sorts the list by priority on request, a person's task first for staff", async () => {
    const ws = await createWorkspace();
    const byAgent = await createTask(ws.project.id, { priority: "high", createdVia: "agent", position: 1000 });
    const byPerson = await createTask(ws.project.id, { priority: "high", createdVia: "person", position: 2000 });
    const tools = getTools(contextFor(ws, ws.owner, "owner"));

    const sorted = (await run(tools.listTasks, { sort: "priority", order: "desc" })) as { id: string }[];
    expect(sorted.map((task) => task.id)).toEqual([byPerson.id, byAgent.id]);
  });

  it("accepts only a user id or 'none' as the assignee filter", async () => {
    const ws = await createWorkspace();
    const tools = getTools(contextFor(ws, ws.owner, "owner"));
    const schema = tools.listTasks.inputSchema as { safeParse: (input: unknown) => { success: boolean } };

    expect(schema.safeParse({ assignedTo: "Jane" }).success).toBe(false);
    expect(schema.safeParse({ assignedTo: "none" }).success).toBe(true);
    expect(schema.safeParse({ assignedTo: ws.member.id }).success).toBe(true);
  });
});
