import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { Page } from "@playwright/test";
import { expect } from "./fixtures";
import { stamp } from "./helpers";

export interface Agent {
  call: <T>(tool: string, args: Record<string, unknown>) => Promise<T>;
  leave: () => Promise<void>;
}

export async function connectAgent(page: Page, baseURL: string): Promise<Agent> {
  const created = await page.request.post("/api/acme/api-keys", { data: { name: `Agent ${stamp()}` } });
  expect(created.ok()).toBe(true);
  const { key, secret } = await created.json();
  const client = new Client({ name: "e2e-agent", version: "0.0.0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL("/api/mcp", baseURL), { requestInit: { headers: { authorization: `Bearer ${secret}` } } }),
  );
  return {
    call: async (tool, args) => {
      const result = await client.callTool({ name: tool, arguments: args });
      const [{ text }] = result.content as Array<{ text: string }>;
      expect(result.isError, text).toBeFalsy();
      return JSON.parse(text);
    },
    leave: async () => {
      await client.close();
      expect((await page.request.delete(`/api/acme/api-keys/${key.id}`)).ok()).toBe(true);
    },
  };
}
