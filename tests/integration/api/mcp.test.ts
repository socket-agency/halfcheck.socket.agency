import { describe, expect, it } from "vitest";
import { POST as mcp } from "@/app/api/mcp/route";
import { createApiKey } from "@/lib/data/api-keys";
import { createWorkspace } from "../../helpers/factories";

const rpc = (body: unknown, token?: string) =>
  new Request("http://localhost/api/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
const listTools = { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} };

describe("POST /api/mcp", () => {
  it("answers missing or invalid keys with a JSON-RPC 401", async () => {
    for (const token of [undefined, "sk_live_nope"]) {
      const response = await mcp(rpc(listTools, token));
      expect(response.status).toBe(401);
      expect(await response.json()).toMatchObject({ jsonrpc: "2.0", error: { code: -32000 } });
    }
  });

  it("serves the tool list to a valid key", async () => {
    const ws = await createWorkspace();
    const { raw } = await createApiKey(ws.agency.id, ws.owner.id, { name: "cli" });
    const response = await mcp(rpc(listTools, raw));
    expect(response.status).toBe(200);
    const body = await response.text();
    expect(body).toContain('"name":"list_tasks"');
    expect(body).toContain('"name":"delete_task"');
  });
});
