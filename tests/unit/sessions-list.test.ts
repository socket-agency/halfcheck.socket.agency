import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { SessionsList } from "@/app/(workspace)/[agencySlug]/[projectSlug]/_components/sessions-list";
import type { SessionListItem, SessionState } from "@/lib/session-view";

vi.mock("next/navigation", () => ({ usePathname: () => "/acme/website", useSearchParams: () => new URLSearchParams() }));

const ENDED_AT = "2026-12-01T12:00:00.000Z";

const session = (name: string, state: SessionState, overrides: Partial<SessionListItem> = {}): SessionListItem => ({
  id: name,
  name,
  state,
  repositoryId: null,
  resumeCommand: null,
  lastSeenAt: "2026-12-01T12:00:00.000Z",
  endedAt: state === "ended" ? ENDED_AT : null,
  startedBy: { id: "u1", name: "Jane" },
  mayEnd: false,
  taskCount: 0,
  waitingCount: 0,
  ...overrides,
});

type Props = Parameters<typeof SessionsList>[0];

const listHtml = (sessions: SessionListItem[], props: Partial<Props> = {}) =>
  renderToStaticMarkup(createElement(SessionsList, { sessions, loading: false, error: null, onRetry: () => {}, selectedIds: [], onSelect: () => {}, onEnd: async () => {}, ...props }));
const textOf = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");

describe("the list of sessions", () => {
  it("explains what a session is, that a comment reaches it, and what idle means", () => {
    const text = textOf(listHtml([session("Search", "running")]));
    expect(text).toContain("A session is one run of Claude Code that works on tasks of this project.");
    expect(text).toContain("A comment that you write on a task goes to the session of that task.");
    expect(text).toContain("Idle means that there was no sign of life for two hours");
  });

  it("puts running and idle sessions before the ended sessions, each with its state in words", () => {
    const text = textOf(listHtml([session("Search", "running"), session("Login", "idle"), session("Old", "ended")]));
    expect(text).toMatch(/Search .*Running .*Login .*Idle .*Ended .*Old .*Ended/);
  });

  it("has no heading for ended sessions when there are none", () => {
    expect(textOf(listHtml([session("Search", "running")]))).not.toContain("Ended");
  });

  it("says how many tasks a session has, who started it, and how many comments wait", () => {
    expect(textOf(listHtml([session("Search", "running", { taskCount: 1, waitingCount: 1 })]))).toMatch(/1 task .*Started by Jane .*1 comment waits/);
    expect(textOf(listHtml([session("Search", "running", { taskCount: 3, waitingCount: 2 })]))).toMatch(/3 tasks .*2 comments wait/);
    expect(textOf(listHtml([session("Search", "running")]))).not.toMatch(/wait/);
  });

  it("offers the command that resumes a session, named for its session, when it is known", () => {
    const html = listHtml([session("Search", "ended", { resumeCommand: "claude --resume 1" }), session("Login", "ended")]);
    expect(html.match(/Copy resume command/g)).toHaveLength(1);
    expect(textOf(html)).toContain("Copy resume command of Search");
  });

  it("marks the session whose tasks the board shows", () => {
    const html = listHtml([session("Search", "running"), session("Login", "idle")], { selectedIds: ["Login"] });
    const buttonOf = (name: string) => html.match(new RegExp(`<button[^>]*>(?:(?!</button>).)*${name}`))?.[0];
    expect(buttonOf("Search")).toContain('aria-pressed="false"');
    expect(buttonOf("Login")).toContain('aria-pressed="true"');
    expect(textOf(html)).toContain("Show the tasks of Search");
  });

  it("offers to end only a session that the person may end", () => {
    const text = textOf(listHtml([session("Search", "running", { mayEnd: true }), session("Login", "idle")]));
    expect(text).toContain("End session Search");
    expect(text).not.toContain("End session Login");
  });

  it("says that it loads, that there are no sessions, and that the list could not be loaded", () => {
    expect(textOf(listHtml([], { loading: true }))).toContain("Loading sessions");
    expect(textOf(listHtml([]))).toContain("No sessions yet.");
    expect(textOf(listHtml([], { error: "Could not load sessions" }))).toMatch(/Could not load sessions .*Retry/);
  });
});
