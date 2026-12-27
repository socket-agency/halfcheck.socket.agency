import { describe, expect, it } from "vitest";
import { requestHost, requestOrigin } from "@/lib/request-origin";

describe("requestOrigin", () => {
  it("prefers the configured public URL and drops a trailing slash", () => {
    const headers = new Headers({ host: "internal:3000" });
    expect(requestOrigin(headers, "https://plan.example.com/")).toBe("https://plan.example.com");
  });

  it("uses the forwarded host and protocol behind a proxy", () => {
    const headers = new Headers({
      host: "internal:3000",
      "x-forwarded-host": "plan.example.com",
      "x-forwarded-proto": "https",
    });
    expect(requestOrigin(headers)).toBe("https://plan.example.com");
  });

  it("falls back to http for a local host without a forwarded protocol", () => {
    expect(requestOrigin(new Headers({ host: "localhost:3210" }))).toBe("http://localhost:3210");
  });

  it("assumes https for any other host without a forwarded protocol", () => {
    expect(requestOrigin(new Headers({ host: "plan.example.com" }))).toBe("https://plan.example.com");
  });

  it("returns an empty origin when the request names no host", () => {
    expect(requestOrigin(new Headers())).toBe("");
  });
});

describe("requestHost", () => {
  it("shows the configured public URL without its protocol", () => {
    expect(requestHost(new Headers({ host: "internal:3000" }), "https://boards.example.com/")).toBe("boards.example.com");
  });

  it("shows the forwarded host behind a proxy", () => {
    const headers = new Headers({ host: "internal:3000", "x-forwarded-host": "boards.example.com" });
    expect(requestHost(headers)).toBe("boards.example.com");
  });

  it("keeps the port of a local host", () => {
    expect(requestHost(new Headers({ host: "localhost:3210" }))).toBe("localhost:3210");
  });

  it("is empty when the request names no host", () => {
    expect(requestHost(new Headers())).toBe("");
  });
});
