import { describe, expect, it } from "vitest";
import { resumeCommand } from "@/lib/session-view";

const CLAUDE_SESSION_ID = "5f0c2a52-0d6e-4b57-9a55-6f6f4e1f2b11";

describe("resumeCommand", () => {
  it("resumes the session in its directory", () => {
    expect(resumeCommand({ directory: "/Users/jane/My Projects/app", claudeSessionId: CLAUDE_SESSION_ID })).toBe(
      `cd '/Users/jane/My Projects/app' && claude --resume ${CLAUDE_SESSION_ID}`,
    );
  });

  it("leaves the directory out when it is not known or not safe in a command", () => {
    for (const directory of [null, "repos/app", "/repos/'; rm --recursive ~; '"]) {
      expect(resumeCommand({ directory, claudeSessionId: CLAUDE_SESSION_ID })).toBe(`claude --resume ${CLAUDE_SESSION_ID}`);
    }
  });

  it("does not exist without a Claude Code id that is a UUID", () => {
    for (const claudeSessionId of [null, "latest", `${CLAUDE_SESSION_ID}; ls`]) {
      expect(resumeCommand({ directory: "/repos/app", claudeSessionId })).toBeNull();
    }
  });
});
