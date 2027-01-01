import { describe, expect, it } from "vitest";
import { isSidebarHidden, isSidebarShortcut, sidebarCookie, sidebarHiddenInCookies, SIDEBAR_COOKIE } from "@/lib/sidebar-preference";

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

describe("sidebarHiddenInCookies", () => {
  it("finds the choice among the other cookies of the browser", () => {
    expect(sidebarHiddenInCookies("session=abc; sidebar=hidden; theme=dark")).toBe(true);
    expect(sidebarHiddenInCookies("sidebar=shown; session=abc")).toBe(false);
    expect(sidebarHiddenInCookies("mysidebar=hidden")).toBe(false);
    expect(sidebarHiddenInCookies("")).toBe(false);
  });
});

describe("isSidebarShortcut", () => {
  const press = (over: Partial<Parameters<typeof isSidebarShortcut>[0]>, apple: boolean) =>
    isSidebarShortcut({ key: "b", metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, repeat: false, ...over }, { apple });

  it("answers to Cmd+B on an Apple device and to Ctrl+B elsewhere", () => {
    expect(press({ metaKey: true }, true)).toBe(true);
    expect(press({ ctrlKey: true }, false)).toBe(true);
    expect(press({ ctrlKey: true, key: "B" }, false)).toBe(true);
  });

  it("leaves Ctrl+B on an Apple device to the text field, where it moves the caret", () => {
    expect(press({ ctrlKey: true }, true)).toBe(false);
    expect(press({ metaKey: true }, false)).toBe(false);
  });

  it("fires once while the keys are held down", () => {
    expect(press({ metaKey: true, repeat: true }, true)).toBe(false);
    expect(press({ ctrlKey: true, repeat: true }, false)).toBe(false);
  });

  it("ignores a plain B and combinations with Alt or Shift", () => {
    expect(press({}, true)).toBe(false);
    expect(press({ metaKey: true, shiftKey: true }, true)).toBe(false);
    expect(press({ ctrlKey: true, altKey: true }, false)).toBe(false);
    expect(press({ metaKey: true, key: "n" }, true)).toBe(false);
  });
});
