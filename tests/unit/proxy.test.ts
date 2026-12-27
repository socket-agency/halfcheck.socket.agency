import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "@/proxy";
import { signSessionToken } from "@/lib/auth";

const request = (path: string, cookie?: string) =>
  new NextRequest(`http://localhost${path}`, cookie ? { headers: { cookie } } : undefined);
const passesThrough = (response: Response) => response.headers.get("x-middleware-next") === "1";

describe("proxy", () => {
  it("lets the public entry points through without a session", async () => {
    for (const path of ["/login", "/login?next=%2Facme", "/api/auth/login", "/api/mcp", "/api/mcp/anything", "/invite/some-token", "/api/invites/accept"]) {
      expect(passesThrough(await proxy(request(path))), path).toBe(true);
    }
  });

  it("sends anonymous page visits to the login page and remembers where they were going", async () => {
    const response = await proxy(request("/acme/website?status=todo"));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("http://localhost/login?next=%2Facme%2Fwebsite%3Fstatus%3Dtodo");
  });

  it("does not add a destination for the root or for protocol-relative paths", async () => {
    expect((await proxy(request("/"))).headers.get("location")).toBe("http://localhost/login");
    expect((await proxy(request("//evil.example.com/x"))).headers.get("location")).toBe("http://localhost/login");
  });

  it("answers anonymous API calls with 401 JSON instead of a redirect", async () => {
    const response = await proxy(request("/api/acme/projects"));
    expect(response.status).toBe(401);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(await response.json()).toEqual({ error: "Unauthorized" });
  });

  it("treats a forged or expired cookie like no cookie", async () => {
    expect((await proxy(request("/acme", "session=not.a.jwt"))).status).toBe(307);
    expect((await proxy(request("/api/acme", "session=not.a.jwt"))).status).toBe(401);
  });

  it("passes signed sessions through to the app; the app checks the token version itself", async () => {
    const token = await signSessionToken({ id: "10000000-0000-4000-a000-000000000001", tokenVersion: 3 });
    expect(passesThrough(await proxy(request("/acme", `session=${token}`)))).toBe(true);
    expect(passesThrough(await proxy(request("/api/acme/projects", `session=${token}`)))).toBe(true);
  });
});
