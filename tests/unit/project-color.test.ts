import { describe, expect, it } from "vitest";
import { PROJECT_COLORS, projectColor, repositoryColorAt } from "@/lib/project-color";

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

describe("repositoryColorAt", () => {
  it("gives the first repositories of a project a color each, by their place in the list", () => {
    const colors = PROJECT_COLORS.map((_, place) => repositoryColorAt(place));
    expect(new Set(colors).size).toBe(PROJECT_COLORS.length);
    for (const color of colors) expect(PROJECT_COLORS).toContain(color);
  });

  it("keeps neighbours in the list far apart in the palette", () => {
    const at = (place: number) => PROJECT_COLORS.indexOf(repositoryColorAt(place) as (typeof PROJECT_COLORS)[number]);
    for (let place = 0; place < PROJECT_COLORS.length; place += 1) {
      expect(Math.abs(at(place + 1) - at(place))).toBeGreaterThan(1);
    }
  });

  it("starts the palette again after its last color", () => {
    expect(repositoryColorAt(PROJECT_COLORS.length)).toBe(repositoryColorAt(0));
  });
});
