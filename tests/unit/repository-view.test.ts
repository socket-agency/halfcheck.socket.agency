import { describe, expect, it } from "vitest";
import { removalText } from "@/lib/repository-view";

describe("removalText", () => {
  it("says how many tasks move to General", () => {
    expect(removalText("iOS", 3)).toBe("Remove iOS? Its 3 tasks move to General.");
    expect(removalText("iOS", 1)).toBe("Remove iOS? Its 1 task moves to General.");
  });

  it("says that no task is affected when the repository is empty", () => {
    expect(removalText("iOS", 0)).toBe("Remove iOS? It has no tasks.");
  });
});
