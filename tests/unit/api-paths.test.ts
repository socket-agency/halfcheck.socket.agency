import { describe, expect, it } from "vitest";
import { attachmentFileUrl, projectApi, projectPageUrl, taskApi, taskPageUrl } from "@/lib/api-paths";

const scope = { agencySlug: "acme", projectSlug: "website-redesign" };

describe("api paths", () => {
  it("builds project, task and attachment URLs from the scope", () => {
    expect(projectApi(scope)).toBe("/api/acme/website-redesign");
    expect(taskApi(scope, "t1")).toBe("/api/acme/website-redesign/tasks/t1");
    expect(attachmentFileUrl(scope, "t1", "a1")).toBe(
      "/api/acme/website-redesign/tasks/t1/attachments/a1/file",
    );
  });

  it("builds the page URL of a task and of the board", () => {
    expect(taskPageUrl(scope, "t1")).toBe("/acme/website-redesign/tasks/t1");
    expect(taskPageUrl(scope, null)).toBe("/acme/website-redesign");
  });

  it("builds the URL of a project page with its sub-path and search parameters", () => {
    expect(projectPageUrl(scope)).toBe("/acme/website-redesign");
    expect(projectPageUrl(scope, ["settings"])).toBe("/acme/website-redesign/settings");
    expect(projectPageUrl(scope, ["tasks", "t 1"])).toBe("/acme/website-redesign/tasks/t%201");
    expect(projectPageUrl(scope, [], { status: "todo", priority: ["high", "low"], empty: undefined })).toBe(
      "/acme/website-redesign?status=todo&priority=high&priority=low",
    );
  });

  it("escapes slugs so odd characters cannot break out of the path", () => {
    expect(projectApi({ agencySlug: "a/b", projectSlug: "c?d" })).toBe("/api/a%2Fb/c%3Fd");
  });
});
