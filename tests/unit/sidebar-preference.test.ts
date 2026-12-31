import { describe, expect, it } from "vitest";
import { isSidebarHidden, isSidebarShortcut, sidebarCookie, SIDEBAR_COOKIE } from "@/lib/sidebar-preference";

describe("sidebar preference", () => {
  it("shows the sidebar until a person hides it", () => {
    expect(isSidebarHidden(undefined)).toBe(false);
    expect(isSidebarHidden("")).toBe(false);
    expect(isSidebarHidden("anything else")).toBe(false);
  });

  it("reads back the choice that it stored", () => {
    const stored = (hidden: boolean) => sidebarCookie(hidden).split(";")[0].split("=");
    expect(stored(true)[0]).toBe(SIDEBAR_COOKIE);
    expect(isSidebarHidden(stored(true)[1])).toBe(true);
    expect(isSidebarHidden(stored(false)[1])).toBe(false);
  });

  it("keeps the choice for a year on every page of the app", () => {
    expect(sidebarCookie(true)).toContain("path=/");
    expect(sidebarCookie(true)).toContain(`max-age=${60 * 60 * 24 * 365}`);
    expect(sidebarCookie(true)).toContain("samesite=lax");
  });
});

describe("isSidebarShortcut", () => {
  const press = (over: Partial<Parameters<typeof isSidebarShortcut>[0]>) =>
    isSidebarShortcut({ key: "b", metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...over });

  it("answers to Cmd+B and to Ctrl+B", () => {
    expect(press({ metaKey: true })).toBe(true);
    expect(press({ ctrlKey: true })).toBe(true);
    expect(press({ ctrlKey: true, key: "B" })).toBe(true);
  });

  it("ignores a plain B and combinations with Alt or Shift", () => {
    expect(press({})).toBe(false);
    expect(press({ metaKey: true, shiftKey: true })).toBe(false);
    expect(press({ ctrlKey: true, altKey: true })).toBe(false);
    expect(press({ metaKey: true, key: "n" })).toBe(false);
  });
});
