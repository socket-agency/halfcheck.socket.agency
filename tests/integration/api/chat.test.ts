import { describe, expect, it, vi } from "vitest";
import { simulateReadableStream } from "ai";
import { POST as chat } from "@/app/api/chat/route";
import { appendMessage, ensureConversation, getConversation, listMessages } from "@/lib/data/conversations";
import { listTasks } from "@/lib/data/tasks";
import { EMPTY_FILTERS } from "@/lib/task-filters";
import { chatLimiter } from "@/lib/rate-limit";
import { addProjectMember, createProject, createTask as seedTask, createUser, createWorkspace } from "../../helpers/factories";
import { jsonRequest } from "../../helpers/request";
import { cookieFor } from "../../helpers/session";

const model = vi.hoisted(() => ({ doStream: vi.fn(), doGenerate: vi.fn() }));

vi.mock("@/lib/ai/model", async () => {
  const { MockLanguageModelV3 } = await import("ai/test");
  return { getModel: () => new MockLanguageModelV3({ doStream: model.doStream, doGenerate: model.doGenerate }) };
});

const usage = {
  inputTokens: { total: 3, noCache: 3, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 10, text: 10, reasoning: undefined },
};
const finish = (unified: "stop" | "tool-calls") => ({ type: "finish", finishReason: { unified, raw: undefined }, logprobs: undefined, usage });

const textReply = (text: string) => async () => ({
  stream: simulateReadableStream({
    chunks: [
      { type: "text-start", id: "t1" },
      { type: "text-delta", id: "t1", delta: text },
      { type: "text-end", id: "t1" },
      finish("stop"),
    ],
  }),
});
const toolCall = (toolName: string, input: unknown) => async () => ({
  stream: simulateReadableStream({
    chunks: [{ type: "tool-call", toolCallId: "call-1", toolName, input: JSON.stringify(input) }, finish("tool-calls")],
  }),
});
const titleReply = async () => ({ content: [{ type: "text", text: "Website launch" }], finishReason: { unified: "stop", raw: undefined }, usage, warnings: [] });

type Workspace = Awaited<ReturnType<typeof createWorkspace>>;
const CHAT_ID = "40000000-0000-4000-a000-000000000001";
const userMessage = (text: string, id = crypto.randomUUID()) => ({ id, role: "user", parts: [{ type: "text", text }] });

async function send(ws: Workspace, user: Workspace["owner"], body: Record<string, unknown>) {
  const request = jsonRequest("/api/chat", {
    method: "POST",
    cookie: await cookieFor(user),
    body: { id: CHAT_ID, agencySlug: ws.agency.slug, projectSlug: ws.project.slug, message: userMessage("hello"), ...body },
  });
  return chat(request);
}

/** Drains the SSE body and waits for the server-side `onFinish` work to land. */
async function settle(response: Response, done: () => Promise<boolean>) {
  await response.text();
  for (let i = 0; i < 50; i++) {
    if (await done()) return;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error("The server-side work after the stream never reached the expected state.");
}

const lastCall = () => model.doStream.mock.calls.at(-1)![0];
const systemPromptOf = (call: { prompt: Array<{ role: string; content: unknown }> }) =>
  String(call.prompt.find((m) => m.role === "system")?.content ?? "");

describe("POST /api/chat", () => {
  it("rejects anonymous, unknown-agency, malformed and rate-limited requests", async () => {
    const ws = await createWorkspace();
    expect((await chat(jsonRequest("/api/chat", { method: "POST", body: {} }))).status).toBe(401);
    expect((await send(ws, ws.outsider, {})).status).toBe(404);
    expect((await send(ws, ws.owner, { projectSlug: "nope" })).status).toBe(404);
    expect((await send(ws, ws.owner, { id: "not-a-uuid" })).status).toBe(400);
    expect((await send(ws, ws.owner, { message: { ...userMessage("x"), role: "assistant" } })).status).toBe(400);
    expect((await send(ws, ws.owner, { message: { id: "m", role: "user", parts: [{ type: "file", url: "x" }] } })).status).toBe(400);
    vi.mocked(chatLimiter.limit).mockResolvedValueOnce({ success: false, limit: 20, remaining: 0, reset: 0 } as never);
    expect((await send(ws, ws.owner, {})).status).toBe(429);
    expect(model.doStream).not.toHaveBeenCalled();
  });

  it("refuses a conversation id that belongs to someone else", async () => {
    const ws = await createWorkspace();
    await ensureConversation(CHAT_ID, ws.agency.id, ws.owner.id);
    expect((await send(ws, ws.client, {})).status).toBe(403);
  });

  it("streams the reply, persists both messages and titles a new conversation", async () => {
    const ws = await createWorkspace();
    model.doStream.mockImplementation(textReply("Hi there"));
    model.doGenerate.mockImplementation(titleReply);

    const response = await send(ws, ws.member, { message: userMessage("What is on the board?", "m-1") });
    expect(response.status).toBe(200);
    await settle(response, async () => (await getConversation(ws.agency.id, ws.member.id, CHAT_ID))?.title !== null);

    const stored = await listMessages(CHAT_ID);
    expect(stored.map((m) => m.role)).toEqual(["user", "assistant"]);
    expect(stored[0].id).toBe("m-1");
    expect(JSON.stringify(stored[1].parts)).toContain("Hi there");
    expect((await getConversation(ws.agency.id, ws.member.id, CHAT_ID))?.title).toBe("Website launch");

    const call = lastCall();
    expect(call.maxOutputTokens).toBe(4096);
    expect(systemPromptOf(call)).toContain(ws.agency.name);
    expect(systemPromptOf(call)).toContain(ws.project.name);
  });

  it("feeds the stored history to the model instead of trusting the client", async () => {
    const ws = await createWorkspace();
    model.doStream.mockImplementation(textReply("one"));
    model.doGenerate.mockImplementation(titleReply);
    await settle(await send(ws, ws.owner, { message: userMessage("first", "m-1") }), async () => (await listMessages(CHAT_ID)).length === 2);

    model.doStream.mockImplementation(textReply("two"));
    await settle(await send(ws, ws.owner, { message: userMessage("second", "m-2") }), async () => (await listMessages(CHAT_ID)).length === 4);

    const roles = lastCall().prompt.map((m: { role: string }) => m.role);
    expect(roles).toEqual(["system", "user", "assistant", "user"]);
  });

  it("stores every assistant reply under its own id, in every conversation", async () => {
    const ws = await createWorkspace();
    const otherChat = "40000000-0000-4000-a000-000000000002";
    model.doGenerate.mockImplementation(titleReply);
    model.doStream.mockImplementation(textReply("one"));
    await settle(await send(ws, ws.owner, { message: userMessage("first") }), async () => (await listMessages(CHAT_ID)).length === 2);
    model.doStream.mockImplementation(textReply("two"));
    await settle(await send(ws, ws.owner, { id: otherChat, message: userMessage("second") }), async () => (await listMessages(otherChat)).length === 2);

    const replies = [...(await listMessages(CHAT_ID)), ...(await listMessages(otherChat))].filter((m) => m.role === "assistant");
    expect(replies).toHaveLength(2);
    expect(replies.every((m) => m.id.length > 0)).toBe(true);
    expect(new Set(replies.map((m) => m.id)).size).toBe(2);
  });

  it("keeps answering after a reply that was cut off in the middle of a tool call", async () => {
    const ws = await createWorkspace();
    await ensureConversation(CHAT_ID, ws.agency.id, ws.owner.id);
    await appendMessage(CHAT_ID, { id: "m-1", role: "user", parts: [{ type: "text", text: "first" }] });
    await appendMessage(CHAT_ID, {
      id: "cut-off-reply",
      role: "assistant",
      parts: [{ type: "tool-listTasks", toolCallId: "call-9", state: "input-available", input: {} }],
    });
    model.doStream.mockImplementation(textReply("still here"));
    model.doGenerate.mockImplementation(titleReply);

    const response = await send(ws, ws.owner, { message: userMessage("second", "m-2") });
    expect(response.status).toBe(200);
    await settle(response, async () => JSON.stringify(await listMessages(CHAT_ID)).includes("still here"));
  });

  it("retrying a turn feeds the user message once and replaces the failed reply", async () => {
    const ws = await createWorkspace();
    model.doStream.mockImplementation(textReply("first try"));
    model.doGenerate.mockImplementation(titleReply);
    await settle(await send(ws, ws.owner, { message: userMessage("first", "m-1") }), async () => (await listMessages(CHAT_ID)).length === 2);

    model.doStream.mockImplementation(textReply("second try"));
    const retried = await send(ws, ws.owner, { message: userMessage("first", "m-1") });
    expect(retried.status).toBe(200);
    await settle(retried, async () => JSON.stringify(await listMessages(CHAT_ID)).includes("second try"));

    expect(lastCall().prompt.map((m: { role: string }) => m.role)).toEqual(["system", "user"]);
    const stored = await listMessages(CHAT_ID);
    expect(stored.map((m) => m.role)).toEqual(["user", "assistant"]);
    expect(JSON.stringify(stored)).not.toContain("first try");
  });

  it("offers each role its own tools", async () => {
    const ws = await createWorkspace();
    model.doStream.mockImplementation(textReply("ok"));
    model.doGenerate.mockImplementation(titleReply);
    const names = async (user: Workspace["owner"]) => {
      await settle(await send(ws, user, { id: crypto.randomUUID() }), async () => true);
      return (lastCall().tools as Array<{ name: string }>).map((t) => t.name).sort();
    };
    const contributor = await createUser({ name: "Contributor" });
    await addProjectMember(ws.project.id, contributor.id, "contributor");
    expect(await names(ws.owner)).toContain("deleteTask");
    expect(await names(ws.member)).toContain("deleteTask"); // agency membership is the floor
    expect(await names(contributor)).toContain("updateTask");
    expect(await names(contributor)).not.toContain("deleteTask");
    const client = await names(ws.client);
    expect(client).toContain("createTask");
    expect(client).not.toContain("updateTask");
  });

  it("runs tool calls against the project with the caller's rights", async () => {
    const ws = await createWorkspace();
    model.doGenerate.mockImplementation(titleReply);
    model.doStream
      .mockImplementationOnce(toolCall("createTask", { title: "From chat", status: "in_progress", priority: "high" }))
      .mockImplementationOnce(textReply("Created"));

    await settle(await send(ws, ws.client, {}), async () => (await listTasks({ projectId: ws.project.id }, EMPTY_FILTERS)).length === 1);
    const [task] = await listTasks({ projectId: ws.project.id }, EMPTY_FILTERS);
    // clients file into the backlog whatever they ask for
    expect(task).toMatchObject({ title: "From chat", status: "backlog", priority: "high", createdBy: ws.client.id });
    expect(model.doStream).toHaveBeenCalledTimes(2);
  });

  it("does not let a tool reach into tasks of projects the caller cannot see", async () => {
    const ws = await createWorkspace();
    const hidden = await seedTask((await createProject(ws.agency.id)).id);
    model.doGenerate.mockImplementation(titleReply);
    model.doStream
      .mockImplementationOnce(toolCall("getTask", { taskId: hidden.id }))
      .mockImplementationOnce(textReply("Done"));

    await settle(await send(ws, ws.client, { projectSlug: undefined }), async () => model.doStream.mock.calls.length === 2);
    const toolResult = JSON.stringify(lastCall().prompt);
    expect(toolResult).toContain("not found");
    expect(toolResult).not.toContain(hidden.title);
  });
});
