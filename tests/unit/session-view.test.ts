import { describe, expect, it } from "vitest";
import { commentDelivery, commentHint, knownSessionIds, onlySeenAgain, openSession, resumeCommand, sessionEndText, withEndedSession, sessionEntries, sessionState, sessionStateLabels } from "@/lib/session-view";

const CLAUDE_SESSION_ID = "5f0c2a52-0d6e-4b57-9a55-6f6f4e1f2b11";

const NOW = new Date("2026-12-01T12:00:00.000Z");
const JUST_UNDER_TWO_HOURS_AGO = "2026-12-01T10:00:01.000Z";
const TWO_HOURS_AGO = "2026-12-01T10:00:00.000Z";

const stored = (id: string, overrides: object = {}) => ({
  id,
  projectId: "6a1d3a5f-4e1c-4b64-8a6b-1a4a6a1d3a5f",
  repositoryId: null,
  name: "Build search",
  claudeSessionId: CLAUDE_SESSION_ID,
  directory: "/repos/app",
  host: "laptop",
  startedBy: "0c0c2a52-0d6e-4b57-9a55-6f6f4e1f2b11",
  readSeq: 7,
  startedAt: new Date(0),
  lastSeenAt: NOW,
  endedAt: null,
  ...overrides,
});

describe("sessionState", () => {
  it("is running until there was no sign of life for two hours, and idle from then on", () => {
    expect(sessionState({ lastSeenAt: JUST_UNDER_TWO_HOURS_AGO, endedAt: null }, NOW)).toBe("running");
    expect(sessionState({ lastSeenAt: TWO_HOURS_AGO, endedAt: null }, NOW)).toBe("idle");
  });

  it("is ended once the session has an end, however recent its last sign of life", () => {
    expect(sessionState({ lastSeenAt: NOW, endedAt: TWO_HOURS_AGO }, NOW)).toBe("ended");
  });

  it("has a word for each state", () => {
    expect(sessionStateLabels).toEqual({ running: "Running", idle: "Idle", ended: "Ended" });
  });
});

describe("sessionEntries", () => {
  it("passes on what the board shows, with its state and the command that resumes it, and nothing else", () => {
    const endedAt = new Date("2026-12-01T11:00:00.000Z");
    expect(sessionEntries([stored("a"), stored("b", { endedAt, claudeSessionId: null, repositoryId: "r" })], NOW)).toEqual([
      {
        id: "a",
        name: "Build search",
        state: "running",
        repositoryId: null,
        resumeCommand: `cd '/repos/app' && claude --resume ${CLAUDE_SESSION_ID}`,
        lastSeenAt: NOW.toISOString(),
        endedAt: null,
      },
      { id: "b", name: "Build search", state: "ended", repositoryId: "r", resumeCommand: null, lastSeenAt: NOW.toISOString(), endedAt: endedAt.toISOString() },
    ]);
  });
});

describe("onlySeenAgain", () => {
  const LATER = new Date("2026-12-01T12:01:00.000Z");
  const shown = sessionEntries([stored("a"), stored("b")], NOW);
  const fresh = (b: object = {}) => sessionEntries([stored("b", { lastSeenAt: LATER, ...b }), stored("a")], NOW);

  it("is true when nothing but the last sign of life is new, in any order", () => {
    expect(onlySeenAgain(shown, fresh())).toBe(true);
  });

  it("is false when a session has another change, came or went", () => {
    expect(onlySeenAgain(shown, fresh({ name: "Build filters" }))).toBe(false);
    expect(onlySeenAgain(shown, fresh({ endedAt: LATER }))).toBe(false);
    expect(onlySeenAgain(shown, shown.slice(1))).toBe(false);
    expect(onlySeenAgain([], shown)).toBe(false);
  });

  it("is false when the sign of life brings an idle session back to running", () => {
    const idle = sessionEntries([stored("a", { lastSeenAt: new Date(TWO_HOURS_AGO) })], NOW);
    expect(onlySeenAgain(idle, sessionEntries([stored("a")], NOW))).toBe(false);
  });
});

describe("openSession", () => {
  it("finds the session of a task unless it ended, is not known, or the task has none", () => {
    const entries = sessionEntries([stored("open"), stored("ended", { endedAt: NOW })], NOW);
    expect(openSession("open", entries)?.id).toBe("open");
    for (const id of ["ended", "unknown", null]) expect(openSession(id, entries)).toBeUndefined();
  });
});

describe("commentDelivery", () => {
  const reading = { readSeq: 20, since: "2026-12-01T10:00:00.000Z" };
  const comment = { createdVia: "person" as const, seq: 20, authorTeam: "agency" as const, createdAt: "2026-12-01T11:00:00.000Z" };

  it("is waiting until the session has read up to the comment, and read from then on", () => {
    expect(commentDelivery({ ...comment, seq: 21 }, reading)).toBe("waiting");
    expect(commentDelivery(comment, reading)).toBe("read");
  });

  it("does not exist for a comment by an agent or of unknown origin, or without a session", () => {
    for (const createdVia of ["agent", null] as const) expect(commentDelivery({ ...comment, createdVia }, reading)).toBeNull();
    expect(commentDelivery(comment, null)).toBeNull();
    expect(commentDelivery({ ...comment, seq: null }, reading)).toBeNull();
  });

  it("says that a comment of a client, or of a person who left the project, is not sent to the session", () => {
    for (const authorTeam of ["client", null] as const) {
      for (const seq of [20, 21]) expect(commentDelivery({ ...comment, authorTeam, seq }, reading)).toBe("notSent");
      expect(commentDelivery({ ...comment, authorTeam, createdVia: "agent" }, reading)).toBeNull();
      expect(commentDelivery({ ...comment, authorTeam }, null)).toBeNull();
    }
  });

  it("does not exist for a comment from before the task joined the session", () => {
    const earlier = { ...comment, createdAt: "2026-12-01T09:59:59.000Z" };
    for (const seq of [3, 21]) expect(commentDelivery({ ...earlier, seq }, reading)).toBeNull();
    expect(commentDelivery({ ...earlier, authorTeam: "client" }, reading)).toBeNull();
    expect(commentDelivery(comment, { ...reading, since: null })).toBeNull();
  });
});

describe("commentHint", () => {
  it("says who gets a comment, and when a session that has ended gets it", () => {
    expect(commentHint({ endedAt: null })).toBe("The session of this task gets your comment.");
    expect(commentHint({ endedAt: NOW.toISOString() })).toBe("The session of this task has ended. It gets your comment if it is still open on its computer, otherwise when it is resumed.");
  });
});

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

describe("knownSessionIds", () => {
  it("keeps the sessions of the project and the tasks without a session", () => {
    expect(knownSessionIds(["a", "none"], ["a", "b"])).toEqual(["a", "none"]);
  });

  it("drops an id that the project does not have", () => {
    expect(knownSessionIds(["gone", "b"], ["a", "b"])).toEqual(["b"]);
    expect(knownSessionIds(["gone"], ["a"])).toBeUndefined();
  });

  it("is nothing without a filter, or for a person who knows no session", () => {
    expect(knownSessionIds(undefined, ["a"])).toBeUndefined();
    expect(knownSessionIds(["a", "none"], [])).toBeUndefined();
  });
});

describe("ending a session in the list", () => {
  it("says what happens to the tasks and to later comments", () => {
    expect(sessionEndText("Search")).toBe("End Search? Its tasks keep the session. It still gets new comments if it is open on its computer, otherwise when it is resumed.");
  });

  it("moves the session to the top of the ended sessions", () => {
    const endedAt = "2027-01-01T12:00:00.000Z";
    const listed = (id: string, ended: string | null) => ({ id, state: ended ? ("ended" as const) : ("running" as const), endedAt: ended, mayEnd: !ended });
    const sessions = [listed("a", null), listed("b", null), listed("c", "2026-12-01T12:00:00.000Z")];
    expect(withEndedSession(sessions, { id: "a", endedAt })).toEqual([sessions[1], listed("a", endedAt), sessions[2]]);
  });
});
