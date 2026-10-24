import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { RESERVED_AGENCY_SLUGS, RESERVED_PROJECT_SLUGS, SLUG_PATTERN, slugify } from "@/lib/slugs";
import { agencySlugSchema, projectSlugSchema } from "@/lib/schemas/slug";

describe("slugify", () => {
  it("lowercases, strips accents and joins words with single hyphens", () => {
    expect(slugify("Acme Agency")).toBe("acme-agency");
    expect(slugify("  Café   Noir!! ")).toBe("cafe-noir");
    expect(slugify("Pixel_Studio / 2026")).toBe("pixel-studio-2026");
  });

  it("never starts or ends with a hyphen and caps the length at 40", () => {
    expect(slugify("--hello--")).toBe("hello");
    const long = slugify("a".repeat(39) + " tail that goes on and on");
    expect(long.length).toBeLessThanOrEqual(40);
    expect(long.endsWith("-")).toBe(false);
    expect(SLUG_PATTERN.test(long)).toBe(true);
  });

  it("returns an empty string when nothing usable is left", () => {
    expect(slugify("!!!")).toBe("");
  });
});

describe("SLUG_PATTERN", () => {
  it.each(["a", "acme", "acme-2", "a1-b2-c3", "x".repeat(40)])("accepts %s", (slug) => {
    expect(SLUG_PATTERN.test(slug)).toBe(true);
  });

  it.each(["", "-acme", "acme-", "Acme", "ac me", "ac_me", "x".repeat(41)])("rejects %j", (slug) => {
    expect(SLUG_PATTERN.test(slug)).toBe(false);
  });
});

describe("agencySlugSchema", () => {
  it("accepts a well-formed slug", () => {
    expect(agencySlugSchema.parse("acme")).toBe("acme");
  });

  it.each([...RESERVED_AGENCY_SLUGS])("rejects the reserved route segment %s", (slug) => {
    expect(agencySlugSchema.safeParse(slug).success).toBe(false);
  });

  it("explains why a reserved slug is rejected", () => {
    const result = agencySlugSchema.safeParse("login");
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0].message).toMatch(/reserved/i);
  });
});

describe("projectSlugSchema", () => {
  it.each([...RESERVED_PROJECT_SLUGS])("rejects the reserved route segment %s", (slug) => {
    expect(projectSlugSchema.safeParse(slug).success).toBe(false);
  });

  it("does not reserve agency-level segments for projects", () => {
    expect(projectSlugSchema.safeParse("login").success).toBe(true);
    expect(agencySlugSchema.safeParse("settings").success).toBe(true);
  });
});

describe("reserved project slugs cover every static route segment", () => {
  const staticSegments = (dir: string) =>
    readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith("[") && !entry.name.startsWith("_"))
      .map((entry) => entry.name);

  it.each([
    "src/app/(workspace)/[agencySlug]",
    "src/app/api/[agencySlug]",
  ])("%s has no static segment a project slug could shadow", (dir) => {
    for (const segment of staticSegments(dir)) {
      expect(RESERVED_PROJECT_SLUGS).toContain(segment);
    }
  });
});
