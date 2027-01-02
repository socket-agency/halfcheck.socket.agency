import { describe, expect, it } from "vitest";
import { POST as mcp } from "@/app/api/mcp/route";
import { createApiKey } from "@/lib/data/api-keys";
import { addComment } from "@/lib/data/comments";
import { createProject } from "@/lib/data/projects";
import { endSession, startSession } from "@/lib/data/sessions";
import { createTask } from "@/lib/data/tasks";
import { createHalfcheckClient } from "../../agent/claude-code/halfcheck-client";
import { CLAUDE_SESSION_ID } from "../helpers/board-messages";
import { createWorkspace } from "../helpers/factories";

describe("the Claude Code client against the MCP endpoint", () => {
  it("peeks at a comment and marks it as read for a person with several projects", async () => {
    const ws = await createWorkspace();
    await createProject(ws.agency.id, { name: "Second project", slug: "second-project" }, ws.owner.id);
    const session = await startSession(ws.project.id, ws.owner.id, { name: "Login", claudeSessionId: CLAUDE_SESSION_ID });
    const task = await createTask(ws.project.id, { title: "Fix the login form", status: "todo", priority: "medium", sessionId: session.id }, ws.owner.id, "agent");
    await addComment(task.id, ws.owner.id, "Still grey", "person");
    const { raw } = await createApiKey(ws.agency.id, ws.owner.id, { name: "mac" });
    const client = createHalfcheckClient({
      endpoint: new URL("http://localhost/api/mcp"),
      apiKey: raw,
      timeoutMs: 10_000,
      fetch: (url, init) => mcp(new Request(url, init)),
    });

    const waiting = await client.peekMessages({ claudeSessionId: CLAUDE_SESSION_ID });
    expect(waiting.session).toEqual({ id: session.id, project: ws.project.slug, ended: false, mayMarkRead: true });
    expect(waiting.messages).toMatchObject([{ taskId: task.id, taskTitle: "Fix the login form", authorRole: "owner", body: "Still grey" }]);

    await endSession(ws.project.id, session.id);
    expect(await client.peekMessages({ claudeSessionId: CLAUDE_SESSION_ID })).toEqual({ ...waiting, session: { ...waiting.session, ended: true } });

    await client.markRead(session.id, waiting.messages[0].seq);
    expect((await client.peekMessages({ claudeSessionId: CLAUDE_SESSION_ID })).messages).toEqual([]);
  });
});
