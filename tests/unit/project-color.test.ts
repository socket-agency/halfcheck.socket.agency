import { describe, expect, it } from "vitest";
import { PROJECT_COLORS, projectColor } from "@/lib/project-color";

describe("projectColor", () => {
  it("always returns a color from the project palette", () => {
    for (const key of ["website-redesign", "mobile-app", "", "x"]) {
      expect(PROJECT_COLORS).toContain(projectColor(key));
    }
  });

  it("is stable for the same key", () => {
    expect(projectColor("website-redesign")).toBe(projectColor("website-redesign"));
  });

  it("spreads different keys across the palette", () => {
    const seen = new Set(Array.from({ length: 60 }, (_, i) => projectColor(`project-${i}`)));
    expect(seen.size).toBeGreaterThanOrEqual(Math.min(4, PROJECT_COLORS.length));
  });

  it("uses only hex colors", () => {
    for (const color of PROJECT_COLORS) expect(color).toMatch(/^#[0-9A-F]{6}$/i);
  });
});
