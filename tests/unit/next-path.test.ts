import { describe, expect, it } from "vitest";
import { loginHref, safeNextPath } from "@/lib/next-path";

describe("safeNextPath", () => {
  it("keeps a same-origin path with its query", () => {
    expect(safeNextPath("/acme/website-redesign?priority=high")).toBe("/acme/website-redesign?priority=high");
  });

  it("falls back to the root when nothing was requested", () => {
    expect(safeNextPath(null)).toBe("/");
    expect(safeNextPath(undefined)).toBe("/");
    expect(safeNextPath("")).toBe("/");
  });

  it("refuses anything that could leave the origin", () => {
    expect(safeNextPath("https://evil.example/")).toBe("/");
    expect(safeNextPath("//evil.example/acme")).toBe("/");
    expect(safeNextPath("/\\evil.example")).toBe("/");
    expect(safeNextPath("javascript:alert(1)")).toBe("/");
    expect(safeNextPath("acme")).toBe("/");
    expect(safeNextPath("/\t/evil.example")).toBe("/");
    expect(safeNextPath("/\n/evil.example")).toBe("/");
    expect(safeNextPath("/.//evil.example")).toBe("/");
    expect(safeNextPath("/%2e//evil.example")).toBe("/");
    expect(safeNextPath("/\\evil.example")).toBe("/");
  });

  it("never bounces back to the login page itself", () => {
    expect(safeNextPath("/login")).toBe("/");
    expect(safeNextPath("/login?next=%2Facme")).toBe("/");
  });
});

describe("loginHref", () => {
  it("brings the person back to the page and its query", () => {
    expect(loginHref("/acme/website?status=todo")).toBe("/login?next=%2Facme%2Fwebsite%3Fstatus%3Dtodo");
  });

  it.each(["/", "//evil.example/acme", "/\\evil.example", "https://evil.example/"])("leaves out %s", (from) => {
    expect(loginHref(from)).toBe("/login");
  });
});
