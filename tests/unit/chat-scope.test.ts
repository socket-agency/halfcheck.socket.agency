import { describe, expect, it } from "vitest";
import * as chatScope from "@/lib/chat-scope";

const projects = ["website", "mobile-app"];

describe("projectSlugFromPath", () => {
  it("returns the project when the path is inside one of the agency's projects", () => {
    expect(chatScope.projectSlugFromPath("/acme/website", "acme", projects)).toBe("website");
    expect(chatScope.projectSlugFromPath("/acme/website/tasks/abc", "acme", projects)).toBe("website");
  });

  it("returns undefined on agency pages, unknown slugs, and other agencies", () => {
    expect(chatScope.projectSlugFromPath("/acme", "acme", projects)).toBeUndefined();
    expect(chatScope.projectSlugFromPath("/acme/all-tasks", "acme", projects)).toBeUndefined();
    expect(chatScope.projectSlugFromPath("/other/website", "acme", projects)).toBeUndefined();
  });
});

describe("toUIMessages", () => {
  it("keeps ids and roles and treats stored parts as the message parts", () => {
    const messages = chatScope.toUIMessages([
      { id: "m1", role: "user", parts: [{ type: "text", text: "Hi" }] },
      { id: "m2", role: "assistant", parts: [{ type: "text", text: "Hello" }] },
    ]);
    expect(messages).toEqual([
      { id: "m1", role: "user", parts: [{ type: "text", text: "Hi" }] },
      { id: "m2", role: "assistant", parts: [{ type: "text", text: "Hello" }] },
    ]);
  });

  it("drops messages whose stored parts are not a list", () => {
    expect(chatScope.toUIMessages([{ id: "bad", role: "assistant", parts: null }])).toEqual([]);
  });
});
