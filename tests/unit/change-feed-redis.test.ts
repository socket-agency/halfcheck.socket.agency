import { createServer, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRedisFeed } from "@/lib/change-feed/redis";

const change = { projectId: "p1", userId: null };

describe("the change feed over the REST protocol of the store", () => {
  let server: Server;
  let url: string;
  let down = false;
  const subscribers = new Map<string, Set<ServerResponse>>();
  const commands: unknown[] = [];

  const run = ([name, channel, message]: string[]) => {
    commands.push([name, channel, message]);
    for (const subscriber of subscribers.get(channel) ?? []) subscriber.write(`data: message,${channel},${message}\n\n`);
    return { result: 1 };
  };

  beforeEach(async () => {
    down = false;
    subscribers.clear();
    commands.length = 0;
    server = createServer((request, response) => {
      const path = decodeURIComponent(request.url ?? "");
      if (down) return response.writeHead(500).end(JSON.stringify({ error: "down" }));
      if (path.startsWith("/subscribe/")) {
        const channel = path.slice("/subscribe/".length);
        const open = subscribers.get(channel) ?? new Set();
        subscribers.set(channel, open.add(response));
        request.socket.on("close", () => open.delete(response));
        response.writeHead(200, { "Content-Type": "text/event-stream" }).write(`data: subscribe,${channel},1\n\n`);
        return;
      }
      let body = "";
      request.on("data", (chunk: Buffer) => (body += chunk.toString()));
      request.on("end", () => {
        const parsed = JSON.parse(body) as string[] | string[][];
        const answer = path === "/pipeline" ? (parsed as string[][]).map(run) : run(parsed as string[]);
        response.end(JSON.stringify(answer));
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterEach(() => {
    server.closeAllConnections();
    server.close();
  });

  const feed = () => createRedisFeed({ url, token: "t" });

  it("brings a published change to the subscribers of the same agency only", async () => {
    const here = vi.fn();
    const elsewhere = vi.fn();
    await feed().subscribe("agency-1", here);
    await feed().subscribe("agency-2", elsewhere);
    await feed().publish("agency-1", change);
    await vi.waitFor(() => expect(here.mock.calls).toEqual([[change]]));
    expect(elsewhere).not.toHaveBeenCalled();
    expect(commands).toEqual([["publish", "changes:agency-1", JSON.stringify(change)]]);
  });

  it("closes the connection to the store when it is no longer needed", async () => {
    const stop = await feed().subscribe("agency-1", vi.fn());
    expect(subscribers.get("changes:agency-1")?.size).toBe(1);
    stop();
    await vi.waitFor(() => expect(subscribers.get("changes:agency-1")?.size).toBe(0));
  });

  it("refuses to subscribe when the store is down", async () => {
    down = true;
    await expect(feed().subscribe("agency-1", vi.fn())).rejects.toThrow("down");
  });
});
