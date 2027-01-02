import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { createChannelServer, pollMessages, readChannelSetup } from "../../agent/claude-code/channel";
import { BoardRefusal, type HalfcheckClient } from "../../agent/claude-code/halfcheck-client";
import { deliveryText, formatMessages } from "../../agent/claude-code/messages";
import { BOARD_SESSION_ID, boardMessage, boardMessages, boardSession, waitingOnBoard } from "../helpers/board-messages";

function fakeTimer() {
  let next: { work: () => Promise<void>; delayMs: number } | null = null;
  return {
    schedule: (work: () => Promise<void>, delayMs: number) => {
      const scheduled = { work, delayMs };
      next = scheduled;
      return () => {
        if (next === scheduled) next = null;
      };
    },
    delay: () => next?.delayMs ?? null,
    async run() {
      const due = next;
      next = null;
      await due?.work();
    },
  };
}

function fakeClient(messages = [boardMessage()]) {
  let readSeq = 0;
  const steps: string[] = [];
  return {
    steps,
    peekMessages: vi.fn<HalfcheckClient["peekMessages"]>(async () => waitingOnBoard(messages.filter(({ seq }) => seq > readSeq))),
    markRead: vi.fn<HalfcheckClient["markRead"]>(async (_, throughSeq) => {
      steps.push("mark");
      readSeq = throughSeq;
    }),
  };
}

function startPolling(client = fakeClient()) {
  const timer = fakeTimer();
  const send = vi.fn<(content: string, count: number) => Promise<void>>(async () => {
    client.steps.push("send");
  });
  const stop = pollMessages({ client, sessionId: BOARD_SESSION_ID, schedule: timer.schedule, send });
  return { client, timer, send, stop };
}

describe("pollMessages", () => {
  it("sends waiting comments once, marks them as read afterwards and asks again after 15 seconds", async () => {
    const { client, timer, send } = startPolling();
    await timer.run();
    expect(send.mock.calls).toEqual([[formatMessages([boardMessage()]), 1]]);
    expect(client.steps).toEqual(["send", "mark"]);
    expect(client.markRead).toHaveBeenCalledWith(BOARD_SESSION_ID, 1);
    expect(timer.delay()).toBe(15_000);
    await timer.run();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("sends the comments of a session that has ended, and tells it to start again on the board", async () => {
    const { client, timer, send } = startPolling();
    client.peekMessages.mockResolvedValueOnce(waitingOnBoard([boardMessage()], { ended: true }));
    await timer.run();
    expect(send.mock.calls).toEqual([[deliveryText([boardMessage()], boardSession({ ended: true })), 1]]);
    expect(client.markRead).toHaveBeenCalledWith(BOARD_SESSION_ID, 1);
  });

  it("sends nothing and marks nothing with the key of another person", async () => {
    const { client, timer, send } = startPolling();
    client.peekMessages.mockResolvedValueOnce(waitingOnBoard([boardMessage()], { mayMarkRead: false }));
    await timer.run();
    expect(send).not.toHaveBeenCalled();
    expect(client.markRead).not.toHaveBeenCalled();
    expect(timer.delay()).toBe(15_000);
  });

  it("does not mark comments as read when sending fails, and sends them with the next poll", async () => {
    const { client, timer, send } = startPolling();
    send.mockRejectedValueOnce(new Error("closed"));
    await timer.run();
    expect(client.markRead).not.toHaveBeenCalled();
    await timer.run();
    expect(send).toHaveBeenCalledTimes(2);
    expect(client.markRead).toHaveBeenCalledTimes(1);
  });

  it("does not send a comment twice when marking it as read failed", async () => {
    const { client, timer, send } = startPolling();
    client.markRead.mockRejectedValueOnce(new Error("offline"));
    await timer.run();
    await timer.run();
    expect(send).toHaveBeenCalledTimes(1);
    expect(client.markRead).toHaveBeenCalledTimes(2);
  });

  it("sends the comments beyond the first 20 with the next poll", async () => {
    const { client, timer, send } = startPolling(fakeClient(boardMessages(23)));
    await timer.run();
    expect(client.markRead).toHaveBeenLastCalledWith(BOARD_SESSION_ID, 20);
    await timer.run();
    expect(client.markRead).toHaveBeenLastCalledWith(BOARD_SESSION_ID, 23);
    expect(send.mock.calls.map(([, count]) => count)).toEqual([20, 3]);
  });

  it("asks once a minute after 5 failures in a row, until a poll succeeds", async () => {
    const { client, timer } = startPolling();
    client.peekMessages.mockRejectedValue(new Error("offline"));
    const delays: (number | null)[] = [];
    for (let poll = 0; poll < 6; poll += 1) {
      await timer.run();
      delays.push(timer.delay());
    }
    expect(delays).toEqual([15_000, 15_000, 15_000, 15_000, 60_000, 60_000]);
    client.peekMessages.mockResolvedValue(waitingOnBoard([]));
    await timer.run();
    expect(timer.delay()).toBe(15_000);
  });

  it("stops asking, and drops an answer that arrives after the stop", async () => {
    const { client, timer, send, stop } = startPolling();
    client.peekMessages.mockImplementation(async () => {
      stop();
      return waitingOnBoard([boardMessage()]);
    });
    await timer.run();
    expect(send).not.toHaveBeenCalled();
    expect(timer.delay()).toBeNull();
  });
});

describe("readChannelSetup", () => {
  const directory = mkdtempSync(path.join(tmpdir(), "halfcheck-channel-"));
  const setupOf = (env: Record<string, string>, args: string[] = []) => readChannelSetup({ env, args, directory }, () => fakeClient());

  it("connects when the channel was switched on and a key is set", () => {
    expect(setupOf({ HALFCHECK_CHANNEL: "on", HALFCHECK_API_KEY: "sk_live_test" })).toHaveProperty("client");
  });

  it("says what is missing instead of losing comments", () => {
    const problem = (env: Record<string, string>, args?: string[]) => JSON.stringify(setupOf(env, args));
    expect(problem({ HALFCHECK_API_KEY: "sk_live_test" })).toMatch(/HALFCHECK_CHANNEL.*hook/);
    expect(problem({ HALFCHECK_CHANNEL: "on" })).toContain("HALFCHECK_API_KEY");
    expect(problem({ HALFCHECK_CHANNEL: "on", HALFCHECK_API_KEY: "${HALFCHECK_API_KEY}" })).toContain("HALFCHECK_API_KEY");
    expect(problem({ HALFCHECK_CHANNEL: "on", HALFCHECK_API_KEY: "sk_live_test" }, ["--url", "http://board.example"])).toContain("--url");
  });
});

async function connectTo(setup: Parameters<typeof createChannelServer>[0]["setup"]) {
  const timer = fakeTimer();
  const server = createChannelServer({ setup, schedule: timer.schedule });
  const claude = new Client({ name: "claude-code", version: "1" });
  const notifications: unknown[] = [];
  claude.fallbackNotificationHandler = async ({ method, params }) => void notifications.push({ method, params });
  const [serverSide, clientSide] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverSide), claude.connect(clientSide)]);
  const listen = (args: Record<string, unknown>) => claude.callTool({ name: "listen", arguments: args });
  return { claude, timer, notifications, listen };
}

describe("createChannelServer", () => {
  it("declares the channel capability, its tool and how to use it", async () => {
    const { claude } = await connectTo({ client: fakeClient() });
    expect(claude.getServerCapabilities()).toEqual({ experimental: { "claude/channel": {} }, tools: {} });
    const { tools } = await claude.listTools();
    expect(tools).toMatchObject([{ name: "listen", inputSchema: { type: "object", required: ["sessionId"] } }]);
    for (const part of ["listen", "start_session", "add_comment", '<channel source="halfcheck-channel"']) expect(claude.getInstructions()).toContain(part);
  });

  it("pushes waiting comments as a channel notification after listen", async () => {
    const client = fakeClient();
    const { timer, notifications, listen } = await connectTo({ client });
    expect(timer.delay()).toBeNull();
    expect((await listen({ sessionId: BOARD_SESSION_ID })).isError).toBeFalsy();
    await timer.run();
    expect(notifications).toEqual([
      {
        method: "notifications/claude/channel",
        params: { content: formatMessages([boardMessage()]), meta: { session_id: BOARD_SESSION_ID, comments: "1" } },
      },
    ]);
    expect(client.markRead).toHaveBeenCalledWith(BOARD_SESSION_ID, 1);
  });

  it("passes the project on to the board", async () => {
    const client = fakeClient();
    const { timer, listen } = await connectTo({ client });
    await listen({ sessionId: BOARD_SESSION_ID, projectSlug: "website" });
    await timer.run();
    expect(client.peekMessages.mock.calls).toEqual(Array(2).fill([{ sessionId: BOARD_SESSION_ID, projectSlug: "website" }]));
  });

  it("answers with the refusal of the board and does not poll", async () => {
    const client = fakeClient();
    client.peekMessages.mockRejectedValue(new BoardRefusal("Say which project: one, two"));
    const { timer, listen } = await connectTo({ client });
    expect(await listen({ sessionId: BOARD_SESSION_ID })).toMatchObject({ isError: true, content: [{ text: "Say which project: one, two" }] });
    expect(timer.delay()).toBeNull();
  });

  it("refuses to listen with the key of another person, and says why", async () => {
    const client = fakeClient();
    client.peekMessages.mockResolvedValue(waitingOnBoard([boardMessage()], { mayMarkRead: false }));
    const { timer, listen } = await connectTo({ client });
    const refused = await listen({ sessionId: BOARD_SESSION_ID });
    expect(refused.isError).toBe(true);
    expect(JSON.stringify(refused.content)).toMatch(/HALFCHECK_API_KEY in the environment belongs to another person.*not delivered/);
    expect(timer.delay()).toBeNull();
  });

  it("listens although the board is out of reach for now", async () => {
    const client = fakeClient();
    client.peekMessages.mockRejectedValue(new Error("offline"));
    const { timer, listen } = await connectTo({ client });
    expect((await listen({ sessionId: BOARD_SESSION_ID })).isError).toBeFalsy();
    expect(timer.delay()).toBe(0);
  });

  it("refuses to listen when the setup is incomplete or the id is not an id", async () => {
    const incomplete = await connectTo({ problem: "No key" });
    expect(await incomplete.listen({ sessionId: BOARD_SESSION_ID })).toMatchObject({ isError: true, content: [{ text: "No key" }] });
    const { listen, timer } = await connectTo({ client: fakeClient() });
    expect((await listen({ sessionId: "my session" })).isError).toBe(true);
    expect(timer.delay()).toBeNull();
  });
});
