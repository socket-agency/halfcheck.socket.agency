import { createServer, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRedisFeed } from "@/lib/change-feed/redis";

const change = { kind: "task" as const, projectId: "p1", userId: null };

describe("the change feed over the REST protocol of the store", () => {
  let server: Server;
  let url: string;
  let down = false;
  let confirms = true;
  const subscribeRequests: unknown[] = [];
  const subscribers = new Map<string, Set<ServerResponse>>();
  const commands: unknown[] = [];

  const run = ([name, channel, message]: string[]) => {
    commands.push([name, channel, message]);
    for (const subscriber of subscribers.get(channel) ?? []) subscriber.write(`data: message,${channel},${message}\n\n`);
    return { result: 1 };
  };

  beforeEach(async () => {
    down = false;
    confirms = true;
    subscribeRequests.length = 0;
    subscribers.clear();
    commands.length = 0;
    server = createServer((request, response) => {
      const path = decodeURIComponent(request.url ?? "");
      if (down) return response.writeHead(500).end(JSON.stringify({ error: "down" }));
      if (path.startsWith("/subscribe/")) {
        const channel = path.slice("/subscribe/".length);
        subscribeRequests.push({ method: request.method, ...request.headers });
        if (!confirms) return response.writeHead(200, { "Content-Type": "text/event-stream" }).end();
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
    await feed().subscribe("agency-1", here, vi.fn());
    await feed().subscribe("agency-2", elsewhere, vi.fn());
    await feed().publish("agency-1", change);
    await vi.waitFor(() => expect(here.mock.calls).toEqual([[change]]));
    expect(elsewhere).not.toHaveBeenCalled();
    expect(commands).toEqual([["publish", "changes:agency-1", JSON.stringify(change)]]);
  });

  it("closes the connection to the store when it is no longer needed", async () => {
    const onLost = vi.fn();
    const stop = await feed().subscribe("agency-1", vi.fn(), onLost);
    expect(subscribers.get("changes:agency-1")?.size).toBe(1);
    stop();
    await vi.waitFor(() => expect(subscribers.get("changes:agency-1")?.size).toBe(0));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(onLost).not.toHaveBeenCalled();
  });

  const connectionOf = (agencyId: string) => [...(subscribers.get(`changes:${agencyId}`) ?? [])][0];

  it.each<[string, (connection: ServerResponse) => void]>([
    ["the store ends the subscription", (connection) => connection.end()],
    ["the connection to the store breaks", (connection) => connection.destroy()],
  ])("says once that the subscription is lost when %s", async (_, lose) => {
    const onLost = vi.fn();
    const onChange = vi.fn();
    await feed().subscribe("agency-1", onChange, onLost);
    await feed().publish("agency-1", change);
    await vi.waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
    expect(onLost).not.toHaveBeenCalled();
    lose(connectionOf("agency-1"));
    await vi.waitFor(() => expect(onLost).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(onLost).toHaveBeenCalledTimes(1);
  });

  it("reads a message that arrives in pieces", async () => {
    const onChange = vi.fn();
    await feed().subscribe("agency-1", onChange, vi.fn());
    const message = `data: message,changes:agency-1,${JSON.stringify(change)}\n\n`;
    connectionOf("agency-1").write(message.slice(0, 40));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(onChange).not.toHaveBeenCalled();
    connectionOf("agency-1").write(message.slice(40));
    await vi.waitFor(() => expect(onChange.mock.calls).toEqual([[change]]));
  });

  it("skips a message that it cannot read and keeps the subscription", async () => {
    const onChange = vi.fn();
    const onLost = vi.fn();
    await feed().subscribe("agency-1", onChange, onLost);
    connectionOf("agency-1").write("data: message,changes:agency-1,not json\n\n");
    connectionOf("agency-1").write(`data: message,changes:agency-1,${JSON.stringify(change)}\n\n`);
    await vi.waitFor(() => expect(onChange.mock.calls).toEqual([[change]]));
    expect(onLost).not.toHaveBeenCalled();
  });

  it("refuses to subscribe when the store closes before it confirms", async () => {
    confirms = false;
    const onLost = vi.fn();
    await expect(feed().subscribe("agency-1", vi.fn(), onLost)).rejects.toThrow("closed");
    expect(onLost).not.toHaveBeenCalled();
  });

  it("asks the store the way its own library does", async () => {
    await feed().subscribe("agency-1", vi.fn(), vi.fn());
    expect(subscribeRequests).toEqual([
      expect.objectContaining({ method: "POST", authorization: "Bearer t", accept: "text/event-stream", "upstash-encoding": "base64" }),
    ]);
  });

  it("refuses to subscribe when the store is down", async () => {
    down = true;
    await expect(feed().subscribe("agency-1", vi.fn(), vi.fn())).rejects.toThrow("down");
  });
});
