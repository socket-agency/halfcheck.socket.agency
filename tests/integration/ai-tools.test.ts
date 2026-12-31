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
