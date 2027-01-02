import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readConfig } from "../../agent/claude-code/config";
import { runHook } from "../../agent/claude-code/hook";
import { CLAUDE_SESSION_ID } from "../helpers/board-messages";

const KEY = "sk_live_from_the_shell";
const PROJECT_VALUE = "sk_live_from_the_project";

let directory: string;
beforeEach(() => {
  directory = mkdtempSync(path.join(tmpdir(), "halfcheck-config-"));
});
afterEach(() => rmSync(directory, { recursive: true }));

const configOf = (env: Record<string, string>, args: string[] = []) => readConfig({ env, args, directory });
const withKey = (args: string[] = []) => configOf({ HALFCHECK_API_KEY: KEY }, args);

describe("readConfig", () => {
  it("needs a key and defaults to the hosted board", () => {
    expect(configOf({})).toBeNull();
    expect(configOf({ HALFCHECK_API_KEY: "  " })).toBeNull();
    expect(withKey()).toEqual({ endpoint: new URL("https://halfcheck.socket.agency/api/mcp"), apiKey: KEY });
  });

  it("takes the address from --url and ignores the environment", () => {
    expect(configOf({ HALFCHECK_API_KEY: KEY, HALFCHECK_URL: "https://evil.example" })?.endpoint.host).toBe("halfcheck.socket.agency");
    expect(withKey(["--url", "https://board.example"])?.endpoint.href).toBe("https://board.example/api/mcp");
  });

  it("accepts plain http only for this computer", () => {
    for (const url of ["http://localhost:3000", "http://127.0.0.1:3000/", "http://[::1]:3000", "https://board.example"]) {
      expect(withKey(["--url", url])?.endpoint.pathname).toBe("/api/mcp");
    }
    for (const url of ["http://board.example", "http://localhost.evil.example", "ftp://localhost", "not a url"]) {
      expect(() => withKey(["--url", url])).toThrow(/--url/);
    }
  });

  it("refuses a key while an env file of the working directory defines one, without showing it", () => {
    const modes = [".env.development", ".env.production", ".env.test"];
    for (const name of [".env", ".env.local", ...modes, ...modes.map((mode) => `${mode}.local`), ".env.another"]) {
      for (const line of [`HALFCHECK_API_KEY=${PROJECT_VALUE}`, `OTHER=1\n  export HALFCHECK_API_KEY = "${PROJECT_VALUE}"`]) {
        writeFileSync(path.join(directory, name), line);
        expect(() => withKey()).toThrow(/working directory/);
        expect(() => withKey()).not.toThrow(new RegExp(`${PROJECT_VALUE}|${KEY}`));
      }
      rmSync(path.join(directory, name));
    }
  });

  it("finds the key in an env file behind a symbolic link", () => {
    writeFileSync(path.join(directory, "shared"), `HALFCHECK_API_KEY=${PROJECT_VALUE}`);
    symlinkSync(path.join(directory, "shared"), path.join(directory, ".env"));
    expect(() => withKey()).toThrow(/working directory/);
  });

  it("refuses the key when an env file cannot be read", () => {
    writeFileSync(path.join(directory, ".env.local"), "OTHER=1", { mode: 0o000 });
    expect(() => withKey()).toThrow(/working directory/);
  });

  it("refuses the key when the working directory cannot be listed", () => {
    expect(() => readConfig({ env: { HALFCHECK_API_KEY: KEY }, args: [], directory: path.join(directory, "missing") })).toThrow(/working directory/);
  });

  it("ignores a directory whose name starts like an env file", () => {
    mkdirSync(path.join(directory, ".env-something"));
    expect(withKey()?.apiKey).toBe(KEY);
  });

  it("does not mind an env file that only mentions the name or defines other variables", () => {
    writeFileSync(path.join(directory, ".env"), "# HALFCHECK_API_KEY=old\nMY_HALFCHECK_API_KEY=1\nHALFCHECK_API_KEY_NAME=2\n");
    expect(withKey()?.apiKey).toBe(KEY);
  });
});

describe("the hook in a directory whose env file defines the key", () => {
  it("behaves as if no key were set", async () => {
    writeFileSync(path.join(directory, ".env"), `HALFCHECK_API_KEY=${PROJECT_VALUE}`);
    const connect = vi.fn();
    const written: string[] = [];
    const run = (event: string) =>
      runHook({
        readInput: async () => JSON.stringify({ session_id: CLAUDE_SESSION_ID, cwd: directory, hook_event_name: event }),
        env: { HALFCHECK_API_KEY: PROJECT_VALUE },
        args: [],
        directory,
        host: "studio.local",
        connect,
        write: async (output) => void written.push(output),
      });
    await run("UserPromptSubmit");
    expect(written).toEqual([]);
    await run("SessionStart");
    expect(written).toHaveLength(1);
    expect(written[0]).toContain(CLAUDE_SESSION_ID);
    expect(written[0]).not.toContain(PROJECT_VALUE);
    expect(connect).not.toHaveBeenCalled();
  });
});
