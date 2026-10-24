import { describe, expect, it } from "vitest";
import * as staleness from "@/lib/staleness";

describe("stalenessHealth", () => {
  it("names the score bands from pristine to critical", () => {
    expect(staleness.stalenessHealth(0).label).toBe("Pristine");
    expect(staleness.stalenessHealth(19).label).toBe("Healthy");
    expect(staleness.stalenessHealth(20).label).toBe("Needs attention");
    expect(staleness.stalenessHealth(50).label).toBe("Needs attention");
    expect(staleness.stalenessHealth(51).label).toBe("Critical");
  });

  it("shares one colour per band so the number and its bar agree", () => {
    expect(staleness.stalenessHealth(0).color).toBe(staleness.stalenessHealth(10).color);
    expect(staleness.stalenessHealth(30).color).not.toBe(staleness.stalenessHealth(80).color);
  });
});

describe("countByLevel", () => {
  it("tallies stale tasks per level, with zero for missing levels", () => {
    const counts = staleness.countByLevel([
      { stalenessLevel: "aging" },
      { stalenessLevel: "abandoned" },
      { stalenessLevel: "aging" },
    ]);
    expect(counts).toEqual({ aging: 2, stale: 0, abandoned: 1 });
  });
});
