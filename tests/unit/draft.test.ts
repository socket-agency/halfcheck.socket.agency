import { describe, expect, it } from "vitest";
import { followServer, isUntouched, startDraft } from "@/lib/draft";

describe("a text that is being edited while the server may hold a newer value", () => {
  it("starts untouched, from the value on screen", () => {
    expect(isUntouched(startDraft("Old text"))).toBe(true);
  });

  it("takes over a newer server value while nothing was typed", () => {
    const followed = followServer(startDraft("Old text"), "Newer text");
    expect(followed).toEqual({ text: "Newer text", startedFrom: "Newer text" });
    expect(isUntouched(followed)).toBe(true);
  });

  it("keeps what was typed when the server value changes", () => {
    const typed = { ...startDraft("Old text"), text: "Old text, and more" };
    expect(followServer(typed, "Newer text")).toBe(typed);
    expect(isUntouched(typed)).toBe(false);
  });

  it("stays the same object when the server value did not change", () => {
    const draft = startDraft("Old text");
    expect(followServer(draft, "Old text")).toBe(draft);
  });
});
