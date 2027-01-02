import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SessionRow } from "@/app/(workspace)/[agencySlug]/[projectSlug]/_components/session-row";
import type { SessionEntry } from "@/lib/session-view";

const session: SessionEntry = {
  id: "s1",
  name: "Build search",
  state: "idle",
  repositoryId: null,
  resumeCommand: "claude --resume 5f0c2a52-0d6e-4b57-9a55-6f6f4e1f2b11",
  lastSeenAt: "2026-12-01T12:00:00.000Z",
  endedAt: null,
};
const row = (overrides: Partial<SessionEntry> = {}) => renderToStaticMarkup(createElement(SessionRow, { session: { ...session, ...overrides } }));

describe("SessionRow", () => {
  it("names the session, says its state in words, and offers the command that resumes it", () => {
    expect(row()).toMatch(/Session<.*Build search.*Idle.*<button.*Copy resume command/);
  });

  it("still offers the command when the session ended", () => {
    expect(row({ state: "ended", endedAt: "2026-12-01T12:00:00.000Z" })).toMatch(/Ended.*Copy resume command/);
  });

  it("offers no command when it is not known how to resume the session", () => {
    const html = row({ resumeCommand: null });
    expect(html).toContain("Build search");
    expect(html).not.toContain("<button");
  });
});
