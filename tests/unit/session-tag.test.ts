import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TaskCard } from "@/app/(workspace)/[agencySlug]/[projectSlug]/_components/task-card";
import { useProject } from "@/app/(workspace)/[agencySlug]/[projectSlug]/_components/project-provider";
import { SessionLaneName } from "@/components/session-tag";
import type { SessionEntry, SessionState } from "@/lib/session-view";
import type { Task } from "@/lib/types";

vi.mock("@/app/(workspace)/[agencySlug]/[projectSlug]/_components/project-provider", () => ({ useProject: vi.fn() }));

const session = (state: SessionState): SessionEntry => ({
  id: "s1",
  name: "Build search",
  state,
  repositoryId: null,
  resumeCommand: null,
  lastSeenAt: "2026-12-01T12:00:00.000Z",
  endedAt: state === "ended" ? "2026-12-01T12:00:00.000Z" : null,
});

const task = { id: "t1", title: "Search", status: "todo", priority: "medium", team: "agency", sessionId: "s1", dueDate: null, reviewsPassed: [] } as unknown as Task;

function card(sessions: SessionEntry[], shown: Task = task, props: { showSession?: boolean } = {}) {
  const project = { role: "owner", repositories: [], features: [], sessions, peopleById: new Map() };
  vi.mocked(useProject).mockReturnValue(project as unknown as ReturnType<typeof useProject>);
  return renderToStaticMarkup(createElement(TaskCard, { task: shown, onOpen: () => {}, ...props }));
}

describe("the session on a card", () => {
  beforeEach(() => vi.mocked(useProject).mockReset());

  it("is a tag with its name, and says in words whether it is running or idle", () => {
    expect(card([session("running")])).toMatch(/Build search.*Session running/);
    expect(card([session("idle")])).toMatch(/Build search.*Session idle/);
  });

  it("draws a running and an idle session with a different shape, not only another color", () => {
    const dot = (state: SessionState) => card([session(state)]).match(/data-session-dot[^>]*class="([^"]*)"/)?.[1].split(" ");
    expect(dot("running")).not.toContain("border");
    expect(dot("idle")).toContain("border");
  });

  it("has no tag in the view by session, where the lane names it", () => {
    expect(card([session("running")], task, { showSession: false })).not.toContain("Build search");
  });

  it("has no tag when the session ended, or when the viewer is not told of it", () => {
    expect(card([session("ended")])).not.toContain("Build search");
    expect(card([])).not.toMatch(/session/i);
    expect(card([session("running")], { ...task, sessionId: null })).not.toContain("Build search");
  });
});

describe("the heading of a session's lane", () => {
  const heading = (sessions: SessionEntry[], id: string, name: string) =>
    renderToStaticMarkup(createElement(SessionLaneName, { entry: { id, name }, sessions })).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

  it("says the name and the state of the session in words", () => {
    expect(heading([session("running")], "s1", "Build search")).toBe("Build search Running");
    expect(heading([session("idle")], "s1", "Build search")).toBe("Build search Idle");
  });

  it("has no state in the lane of tasks without a running session", () => {
    expect(heading([session("running")], "none", "No running session")).toBe("No running session");
  });
});
