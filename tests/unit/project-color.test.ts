import { describe, expect, it } from "vitest";
import { NO_REPOSITORY } from "@/lib/schemas/task";
import { PROJECT_COLORS, projectColor, repositoryColor } from "@/lib/project-color";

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

describe("repositoryColor", () => {
  const id = "5f0c2f4e-3d0b-4a53-9f5a-0f3f5f0c2f4e";

  it("gives a repository a stable color of the palette, from its id", () => {
    expect(PROJECT_COLORS).toContain(repositoryColor(id));
    expect(repositoryColor(id)).toBe(repositoryColor(id));
  });

  it("keeps General neutral, so that it does not look like a repository", () => {
    expect(repositoryColor(NO_REPOSITORY)).toBe("var(--muted-foreground)");
  });
});
