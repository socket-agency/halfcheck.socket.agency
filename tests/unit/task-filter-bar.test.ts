import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TaskFilterBar } from "@/components/task-filter-bar";
import { EMPTY_FILTERS } from "@/lib/task-filters";

const barText = (sessionId: string[] | undefined, sessions: { id: string; name: string }[]) =>
  renderToStaticMarkup(
    createElement(TaskFilterBar, { filters: { ...EMPTY_FILTERS, sessionId }, onChange: () => {}, people: { agencyTeam: [], clients: [] }, sessions }),
  )
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ");

describe("the session in the filter bar", () => {
  it("names each session whose tasks are shown, with a way to remove it", () => {
    const text = barText(["s1", "none"], [{ id: "s1", name: "Build search" }, { id: "s2", name: "Fix login" }]);
    expect(text).toContain("Remove the filter: Session: Build search");
    expect(text).toContain("Session: No session");
    expect(text).not.toContain("Fix login");
  });

  it("speaks of an ended session while its name is not known", () => {
    expect(barText(["s1"], [])).toContain("Session: Ended session");
  });

  it("is absent without a filter by session", () => {
    expect(barText(undefined, [{ id: "s1", name: "Build search" }])).not.toContain("Session:");
  });
});
