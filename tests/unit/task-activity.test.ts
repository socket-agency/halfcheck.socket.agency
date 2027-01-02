import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useProject } from "@/app/(workspace)/[agencySlug]/[projectSlug]/_components/project-provider";
import { TaskActivity } from "@/app/(workspace)/[agencySlug]/[projectSlug]/_components/task-activity";
import type { SessionEntry, SessionReading } from "@/lib/session-view";

vi.mock("@/app/(workspace)/[agencySlug]/[projectSlug]/_components/project-provider", () => ({ useProject: vi.fn() }));

const SESSION: SessionEntry = {
  id: "s1",
  name: "Build search",
  state: "running",
  repositoryId: null,
  resumeCommand: null,
  lastSeenAt: "2026-12-01T12:00:00.000Z",
  endedAt: null,
};
const READING: SessionReading = { id: "s1", readSeq: 5, startedAt: "2026-12-01T10:00:00.000Z" };

const comment = (seq: number, body: string, createdVia: "person" | "agent" = "person") => ({
  id: `c${seq}`,
  taskId: "t1",
  seq,
  body,
  createdVia,
  createdAt: `2026-12-01T11:00:0${seq}.000Z`,
  authorId: "u1",
  authorName: "Jane",
  authorTeam: "agency",
});

type Props = Parameters<typeof TaskActivity>[0];

function activity({ comments = [], events = [], ...props }: { comments?: object[]; events?: object[]; session?: SessionEntry; reading?: SessionReading | null }) {
  const history = { events: { events, loading: false, error: null }, comments: { comments, loading: false, error: null } };
  return renderToStaticMarkup(createElement(TaskActivity, { ...history, ...props } as unknown as Props));
}

beforeEach(() => {
  const project = { peopleById: new Map(), repositoryNames: new Map(), featureNames: new Map(), sessionNames: new Map([["s1", "Build search"], ["s2", "Fix login"]]) };
  vi.mocked(useProject).mockReturnValue(project as unknown as ReturnType<typeof useProject>);
});

describe("the comments of a task with a session", () => {
  it("say under each comment of a person whether the session read it", () => {
    const html = activity({ session: SESSION, reading: READING, comments: [comment(5, "Too slow"), comment(6, "Add dates"), comment(7, "On it", "agent")] });
    expect(html).toMatch(/Too slow.*Read by the session.*Add dates.*Waiting for the session.*On it/);
    expect(html.match(/(Read by|Waiting for) the session/g)).toHaveLength(2);
  });

  it("say that a comment of a client is not sent to the session", () => {
    const html = activity({ session: SESSION, reading: READING, comments: [{ ...comment(6, "Any news?"), authorTeam: "client" }] });
    expect(html).toMatch(/Any news\?.*Not sent to the session/);
    expect(html).not.toContain("Waiting for the session");
  });

  it("come with a line above the field that says who gets a comment", () => {
    expect(activity({ session: SESSION, reading: READING })).toMatch(/The session of this task gets your comment\..*<textarea/);
    expect(activity({ session: { ...SESSION, endedAt: "2026-12-01T12:00:00.000Z" }, reading: READING })).toMatch(/waits until the session is resumed\..*<textarea/);
  });

  it("say nothing of a session on a task without a session", () => {
    expect(activity({ reading: null, comments: [comment(6, "Add dates")] })).not.toMatch(/session/i);
  });
});

describe("the log of a task whose session changed", () => {
  const change = (oldValue: string | null, newValue: string | null) => {
    const event = { id: "e1", taskId: "t1", type: "session_changed", actorName: "Jane", oldValue, newValue, metadata: null, createdAt: "2026-12-01T11:00:00.000Z" };
    return activity({ reading: null, events: [event] }).replace(/<[^>]*>/g, "");
  };

  it("names the session before and after the change", () => {
    expect(change("s1", "s2")).toContain("Jane changed the session from Build search to Fix login");
    expect(change(null, "s1")).toContain("Jane changed the session from no session to Build search");
  });
});
