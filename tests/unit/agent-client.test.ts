import { describe, expect, it, vi } from "vitest";
import { BoardRefusal, createHalfcheckClient, readConfig } from "../../agent/claude-code/halfcheck-client";
import { BOARD_SESSION_ID, boardMessage, CLAUDE_SESSION_ID, waitingOnBoard } from "../helpers/board-messages";

const KEY = "sk_live_do_not_show";

interface Rpc {
  id?: number;
  method: string;
  params?: { protocolVersion?: string; name?: string; arguments?: Record<string, unknown> };
}

const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });

function fakeBoard(answer: (name: string, args: Record<string, unknown>) => { data: unknown; isError?: boolean }) {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const requests: { url: string; method: string; authorization: string | null }[] = [];
  const fetch = async (url: string | URL, init?: RequestInit) => {
    requests.push({ url: String(url), method: init?.method ?? "GET", authorization: new Headers(init?.headers).get("authorization") });
    const { id, method, params } = JSON.parse(String(init?.body)) as Rpc;
    if (id === undefined) return new Response(null, { status: 202 });
    if (method === "initialize") {
      return json({ jsonrpc: "2.0", id, result: { protocolVersion: params?.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "halfcheck", version: "1" } } });
    }
    const call = { name: params?.name ?? "", args: params?.arguments ?? {} };
    calls.push(call);
    const { data, isError = false } = answer(call.name, call.args);
    return json({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: JSON.stringify(data) }], isError } });
  };
  return { fetch, calls, requests };
}

const clientOf = (fetch: (url: string | URL, init?: RequestInit) => Promise<Response>, timeoutMs = 1000) =>
  createHalfcheckClient({ endpoint: new URL("https://board.test/api/mcp"), apiKey: KEY, timeoutMs, fetch });

const messageOf = (work: Promise<unknown>) =>
  work.then(
    () => "no error",
    (error: unknown) => `${String(error)} ${JSON.stringify(error)} ${String((error as Error).stack)} ${String((error as Error).cause)}`,
  );

describe("readConfig", () => {
  it("needs a key and defaults to the hosted board", () => {
    expect(readConfig({})).toBeNull();
    expect(readConfig({ HALFCHECK_API_KEY: "  " })).toBeNull();
    expect(readConfig({ HALFCHECK_API_KEY: KEY })).toEqual({ endpoint: new URL("https://halfcheck.socket.agency/api/mcp"), apiKey: KEY });
  });

  it("accepts plain http only for this computer", () => {
    for (const url of ["http://localhost:3000", "http://127.0.0.1:3000/", "http://[::1]:3000", "https://board.example"]) {
      expect(readConfig({ HALFCHECK_API_KEY: KEY, HALFCHECK_URL: url })?.endpoint.pathname).toBe("/api/mcp");
    }
    for (const url of ["http://board.example", "http://localhost.evil.example", "ftp://localhost", "not a url"]) {
      expect(() => readConfig({ HALFCHECK_API_KEY: KEY, HALFCHECK_URL: url })).toThrow(/HALFCHECK_URL/);
    }
  });
});

describe("createHalfcheckClient", () => {
  it("peeks at the waiting comments without marking them as read", async () => {
    const board = fakeBoard(() => ({ data: { ...waitingOnBoard([boardMessage()]), throughSeq: 1 } }));
    expect(await clientOf(board.fetch).peekMessages({ claudeSessionId: CLAUDE_SESSION_ID })).toEqual(waitingOnBoard([boardMessage()]));
    expect(board.calls).toEqual([{ name: "get_session_messages", args: { claudeSessionId: CLAUDE_SESSION_ID, peek: true } }]);
  });

  it("sends the key as a Bearer token and only POST requests", async () => {
    const board = fakeBoard(() => ({ data: waitingOnBoard([]) }));
    await clientOf(board.fetch).peekMessages({ claudeSessionId: CLAUDE_SESSION_ID });
    expect(new Set(board.requests.map(({ method }) => method))).toEqual(new Set(["POST"]));
    expect(new Set(board.requests.map(({ authorization }) => authorization))).toEqual(new Set([`Bearer ${KEY}`]));
  });

  it("marks comments as read in the project that the peek named", async () => {
    const board = fakeBoard((name) => ({ data: name === "mark_session_read" ? { read: {} } : waitingOnBoard([boardMessage()]) }));
    const client = clientOf(board.fetch);
    await client.peekMessages({ claudeSessionId: CLAUDE_SESSION_ID });
    await client.markRead(BOARD_SESSION_ID, 4);
    expect(board.calls.at(-1)).toEqual({ name: "mark_session_read", args: { projectSlug: "website", sessionId: BOARD_SESSION_ID, throughSeq: 4 } });
  });

  it("reports the refusal of the board in its own words", async () => {
    const board = fakeBoard(() => ({ data: { error: "Session not found" }, isError: true }));
    const peek = clientOf(board.fetch).peekMessages({ sessionId: BOARD_SESSION_ID });
    await expect(peek).rejects.toBeInstanceOf(BoardRefusal);
    await expect(peek).rejects.toThrow("Session not found");
  });

  it("refuses an answer of another shape", async () => {
    const board = fakeBoard(() => ({ data: { messages: [{ body: 1 }] } }));
    await expect(clientOf(board.fetch).peekMessages({ sessionId: BOARD_SESSION_ID })).rejects.toThrow();
  });

  it("gives up after its timeout", async () => {
    const started = Date.now();
    const silent = () => new Promise<Response>(() => undefined);
    await expect(clientOf(silent, 50).peekMessages({ sessionId: BOARD_SESSION_ID })).rejects.toThrow(/50 ms/);
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it("connects again after a failure", async () => {
    const board = fakeBoard(() => ({ data: waitingOnBoard([]) }));
    let online = false;
    const client = clientOf(async (url, init) => {
      if (!online) throw new Error("offline");
      return board.fetch(url, init);
    });
    await expect(client.peekMessages({ sessionId: BOARD_SESSION_ID })).rejects.toThrow("offline");
    online = true;
    expect(await client.peekMessages({ sessionId: BOARD_SESSION_ID })).toEqual(waitingOnBoard([]));
  });

  it("never shows the key in an error or a log", async () => {
    const logs = (["log", "info", "warn", "error", "debug"] as const).map((level) => vi.spyOn(console, level).mockImplementation(() => undefined));
    const failures = [
      async () => {
        throw new Error(`bad header Bearer ${KEY}`);
      },
      async () => new Response(`denied for ${KEY}`, { status: 401 }),
      fakeBoard(() => ({ data: { error: `no access with ${KEY}` }, isError: true })).fetch,
    ];
    for (const fetch of failures) {
      const shown = await messageOf(clientOf(fetch).peekMessages({ sessionId: BOARD_SESSION_ID }));
      expect(shown).not.toBe("no error");
      expect(shown).not.toContain(KEY);
    }
    expect(logs.flatMap((log) => log.mock.calls)).toEqual([]);
    logs.forEach((log) => log.mockRestore());
  });
});
