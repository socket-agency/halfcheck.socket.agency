import { describe, expect, it } from "vitest";
import { skeletonForPath } from "@/lib/skeleton-for-path";

describe("skeletonForPath", () => {
  it("shows the dashboard's shape for the agency's first page", () => {
    expect(skeletonForPath("/acme")).toBe("dashboard");
    expect(skeletonForPath("/acme/")).toBe("dashboard");
  });

  it("shows a board for a project and for a task opened on it", () => {
    expect(skeletonForPath("/acme/website")).toBe("board");
    expect(skeletonForPath("/acme/website/tasks/123")).toBe("board");
  });

  it("shows the shape of a project's own pages", () => {
    expect(skeletonForPath("/acme/website/members")).toBe("members");
    expect(skeletonForPath("/acme/website/settings")).toBe("settings");
  });

  it("shows the shape of the agency's pages, which are not projects", () => {
    expect(skeletonForPath("/acme/all-tasks")).toBe("allTasks");
    expect(skeletonForPath("/acme/members")).toBe("members");
    expect(skeletonForPath("/acme/api-keys")).toBe("apiKeys");
    expect(skeletonForPath("/acme/settings")).toBe("settings");
  });
});
