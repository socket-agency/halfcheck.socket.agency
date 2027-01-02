import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { runHook } from "../../agent/claude-code/hook";
import { BOARD_SESSION_ID, boardMessage, boardMessages, CLAUDE_SESSION_ID, waitingOnBoard } from "../helpers/board-messages";

const KEY = { HALFCHECK_API_KEY: "sk_live_test" };
const EMPTY_DIRECTORY = mkdtempSync(path.join(tmpdir(), "halfcheck-hook-"));

function setUp(input: Record<string, unknown> | string, { env = KEY as Record<string, string>, args = [] as string[], waiting = waitingOnBoard([boardMessage()]) } = {}) {
  const steps: string[] = [];
  const written: string[] = [];
  const client = {
    peekMessages: vi.fn(async () => {
      steps.push("peek");
      return waiting;
    }),
    markRead: vi.fn(async () => {
      steps.push("mark");
    }),
  };
  const connect = vi.fn(() => client);
  const write = vi.fn(async (text: string) => {
    steps.push("write");
    written.push(text);
  });
  const stdin = typeof input === "string" ? input : JSON.stringify({ session_id: CLAUDE_SESSION_ID, cwd: "/work/site", ...input });
  const run = () => runHook({ readInput: async () => stdin, env, args, directory: EMPTY_DIRECTORY, host: "studio.local", connect, write });
  return { run, client, connect, write, written, steps };
}

describe("runHook", () => {
  it("writes the waiting comments first and marks them as read afterwards", async () => {
    const hook = setUp({ hook_event_name: "UserPromptSubmit", prompt: "go on" });
    await hook.run();
    expect(hook.steps).toEqual(["peek", "write", "mark"]);
    expect(hook.client.peekMessages).toHaveBeenCalledWith({ claudeSessionId: CLAUDE_SESSION_ID });
    expect(hook.client.markRead).toHaveBeenCalledWith(BOARD_SESSION_ID, 1);
    expect(JSON.parse(hook.written[0]).hookSpecificOutput.additionalContext).toContain("The button is still grey");
  });

  it("takes the address of the board from its arguments and never from the environment", async () => {
    const hook = setUp({ hook_event_name: "Stop" }, { env: { ...KEY, HALFCHECK_URL: "https://evil.example" }, args: ["--url", "https://board.example"] });
    await hook.run();
    expect(hook.connect).toHaveBeenCalledWith({ endpoint: new URL("https://board.example/api/mcp"), apiKey: KEY.HALFCHECK_API_KEY });
  });

  it("marks only the comments that it showed", async () => {
    const hook = setUp({ hook_event_name: "UserPromptSubmit" }, { waiting: waitingOnBoard(boardMessages(23)) });
    await hook.run();
    expect(hook.client.markRead).toHaveBeenCalledWith(BOARD_SESSION_ID, 20);
  });

  it("leaves the comments unread when the output could not be written", async () => {
    const hook = setUp({ hook_event_name: "Stop", stop_hook_active: false });
    hook.write.mockRejectedValue(new Error("EPIPE"));
    await hook.run();
    expect(hook.client.markRead).not.toHaveBeenCalled();
  });

  it("asks the board nothing without a key, and still tells the session its id", async () => {
    const prompt = setUp({ hook_event_name: "UserPromptSubmit" }, { env: {} });
    await prompt.run();
    expect(prompt.connect).not.toHaveBeenCalled();
    expect(prompt.written).toEqual([]);

    const start = setUp({ hook_event_name: "SessionStart", source: "startup" }, { env: {} });
    await start.run();
    expect(start.connect).not.toHaveBeenCalled();
    expect(start.written[0]).toContain(CLAUDE_SESSION_ID);
  });

  it("says nothing when the board cannot be reached, except the id at the start", async () => {
    for (const event of ["UserPromptSubmit", "Stop"]) {
      const hook = setUp({ hook_event_name: event });
      hook.client.peekMessages.mockRejectedValue(new Error("offline"));
      await hook.run();
      expect(hook.written).toEqual([]);
    }
    const start = setUp({ hook_event_name: "SessionStart", source: "resume" });
    start.client.peekMessages.mockRejectedValue(new Error("offline"));
    await start.run();
    expect(start.written[0]).toContain(CLAUDE_SESSION_ID);
  });

  it("survives a refused read mark, a wrong address and input that is not JSON", async () => {
    const refused = setUp({ hook_event_name: "UserPromptSubmit" });
    refused.client.markRead.mockRejectedValue(new Error("forbidden"));
    await expect(refused.run()).resolves.toBeUndefined();

    const wrongAddress = setUp({ hook_event_name: "Stop" }, { args: ["--url", "http://board.example"] });
    await expect(wrongAddress.run()).resolves.toBeUndefined();
    expect(wrongAddress.connect).not.toHaveBeenCalled();

    const garbage = setUp("not json");
    await expect(garbage.run()).resolves.toBeUndefined();
    expect(garbage.written).toEqual([]);
  });

  it("asks nothing when a stop hook already continued the session", async () => {
    const hook = setUp({ hook_event_name: "Stop", stop_hook_active: true });
    await hook.run();
    expect(hook.connect).not.toHaveBeenCalled();
    expect(hook.written).toEqual([]);
  });

  it("delivers nothing with the key of another person, and says why only when the session starts", async () => {
    const waiting = waitingOnBoard([boardMessage()], { mayMarkRead: false, ended: true });
    for (const event of ["UserPromptSubmit", "Stop"]) {
      const hook = setUp({ hook_event_name: event }, { waiting });
      await hook.run();
      expect(hook.written).toEqual([]);
      expect(hook.client.markRead).not.toHaveBeenCalled();
    }
    const start = setUp({ hook_event_name: "SessionStart", source: "resume" }, { waiting });
    await start.run();
    expect(start.written[0]).toMatch(/HALFCHECK_API_KEY in the environment belongs to another person.*not delivered/);
    expect(start.written[0]).not.toContain("The button is still grey");
    expect(start.written[0]).not.toContain("call start_session again");
    expect(start.client.markRead).not.toHaveBeenCalled();
  });

  it("tells a resumed session its id on the board", async () => {
    const hook = setUp({ hook_event_name: "SessionStart", source: "resume" }, { waiting: waitingOnBoard([]) });
    await hook.run();
    expect(hook.written[0]).toContain(BOARD_SESSION_ID);
    expect(hook.client.markRead).not.toHaveBeenCalled();
  });
});
