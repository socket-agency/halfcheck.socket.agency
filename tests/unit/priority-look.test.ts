import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PriorityBadge } from "@/components/priority-badge";
import { priorityCardClasses } from "@/lib/priority-card";
import { priorityColors } from "@/lib/task-config";
import type { TaskPriority } from "@/lib/types";

const badge = (priority: TaskPriority) => renderToStaticMarkup(createElement(PriorityBadge, { priority }));

describe("priorityCardClasses", () => {
  it("gives an urgent card a wash and a border in the priority color, stronger on hover", () => {
    const classes = priorityCardClasses("urgent").split(" ");
    expect(classes).toContain("border-(--priority)/55");
    expect(classes).toContain("hover:border-(--priority)/80");
    expect(classes).toContain("bg-[color-mix(in_srgb,var(--priority)_9%,var(--card))]");
  });

  it("gives a high card a fainter border in the priority color, stronger on hover, and no wash", () => {
    const classes = priorityCardClasses("high").split(" ");
    expect(classes).toContain("border-(--priority)/40");
    expect(classes).toContain("hover:border-(--priority)/65");
    expect(classes.some((name) => name.startsWith("bg-"))).toBe(false);
  });

  it("leaves a medium and a low card without any priority color", () => {
    for (const priority of ["medium", "low"] as const) {
      expect(priorityCardClasses(priority)).not.toContain("--priority");
    }
  });

  it("draws every card with an even border, never a thicker edge on one side", () => {
    for (const priority of ["urgent", "high", "medium", "low"] as const) {
      expect(priorityCardClasses(priority)).not.toMatch(/border-[trblxyse](-|\s|$)/);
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
