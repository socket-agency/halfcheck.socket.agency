import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PriorityBadge } from "@/components/priority-badge";
import { priorityCardClasses } from "@/lib/priority-card";
import { priorityColors } from "@/lib/task-config";
import type { TaskPriority } from "@/lib/types";

const badge = (priority: TaskPriority) => renderToStaticMarkup(createElement(PriorityBadge, { priority }));

describe("priorityCardClasses", () => {
  it("keeps the left edge of an urgent and of a high card in the full priority color, at rest and on hover", () => {
    for (const priority of ["urgent", "high"] as const) {
      const classes = priorityCardClasses(priority).split(" ");
      expect(classes).toContain("border-l-(--priority)");
      expect(classes).toContain("hover:border-l-(--priority)");
    }
  });

  it("gives an urgent card a wash and a border in the priority color", () => {
    const classes = priorityCardClasses("urgent");
    expect(classes).toContain("border-(--priority)/55");
    expect(classes).toContain("bg-[color-mix(in_srgb,var(--priority)_9%,var(--card))]");
  });

  it("leaves the edge of a medium and of a low card uncolored", () => {
    for (const priority of ["medium", "low"] as const) {
      expect(priorityCardClasses(priority)).not.toContain("--priority");
    }
  });
});

describe("PriorityBadge", () => {
  it("names the priority in plain text and hides its icon from assistive technology", () => {
    expect(badge("urgent")).toContain("Urgent");
    expect(badge("urgent")).toContain('aria-hidden="true"');
    expect(badge("medium")).not.toContain("<svg");
  });

  it("keeps its own text and icon colors where a highlighted menu item recolors its descendants", () => {
    expect(badge("urgent")).toMatch(/<span[^>]*style="[^"]*(?<!-)color:var\(--background\)/);
    expect(badge("urgent")).toMatch(/<svg[^>]*style="[^"]*color:inherit/);
    expect(badge("high")).toMatch(/<svg[^>]*style="[^"]*color:inherit/);
  });

  it("writes Low in a readable gray and keeps the dimmer gray for its tint", () => {
    expect(badge("low")).not.toMatch(new RegExp(`(?<!-)color:${priorityColors.low}`, "i"));
    expect(badge("low")).toMatch(new RegExp(`background-color:${priorityColors.low}`, "i"));
  });
});
