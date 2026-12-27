import { describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { POST as login } from "@/app/api/auth/login/route";
import { POST as logout } from "@/app/api/auth/logout/route";
import { GET as me, PATCH as updateMe } from "@/app/api/auth/me/route";
import { POST as changePassword } from "@/app/api/auth/change-password/route";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/auth";
import { hashPassword, verifyPassword } from "@/lib/password";
import { loginLimiter } from "@/lib/rate-limit";
import { createUser, createWorkspace } from "../../helpers/factories";
import { jsonRequest } from "../../helpers/request";
import { cookieFor } from "../../helpers/session";

const PASSWORD = "correct horse battery";
let cachedHash: string | undefined;
const passwordHash = async () => (cachedHash ??= await hashPassword(PASSWORD));

const sessionCookie = (response: Response) => {
  const header = response.headers.get("set-cookie") ?? "";
  const match = header.match(new RegExp(`${SESSION_COOKIE}=([^;]*)`));
  return { value: match?.[1] ?? null, header };
};

describe("POST /api/auth/login", () => {
  it("answers 503 with a readable message when the rate-limit store cannot be reached", async () => {
    await createUser({ email: "down@x.test", name: "Down", password: await passwordHash() });
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(loginLimiter.limit).mockRejectedValueOnce(new Error("fetch failed"));
    const response = await login(jsonRequest("/api/auth/login", { method: "POST", body: { email: "down@x.test", password: PASSWORD } }));
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "Sign-in is temporarily unavailable. Please try again in a minute." });
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(logged).toHaveBeenCalled();
    logged.mockRestore();
  });

  it("answers 503 when the rate-limit store times out, even though the limiter then reports success", async () => {
    await createUser({ email: "slow@x.test", name: "Slow", password: await passwordHash() });
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(loginLimiter.limit).mockResolvedValueOnce({ success: true, limit: 5, remaining: 0, reset: 0, pending: Promise.resolve(), reason: "timeout" });
    const response = await login(jsonRequest("/api/auth/login", { method: "POST", body: { email: "slow@x.test", password: PASSWORD } }));
    expect(response.status).toBe(503);
    expect(response.headers.get("set-cookie")).toBeNull();
    logged.mockRestore();
  });

  it("signs in with a normalised email and sets a session cookie", async () => {
    const user = await createUser({ email: "alice@x.test", name: "Alice", password: await passwordHash() });
    const response = await login(jsonRequest("/api/auth/login", { method: "POST", body: { email: "  Alice@X.test ", password: PASSWORD } }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      user: { id: user.id, name: "Alice", email: "alice@x.test", avatarUrl: null, lastActiveAgencyId: null },
    });

    const cookie = sessionCookie(response);
    expect(cookie.header).toMatch(/HttpOnly/i);
    expect(cookie.header).toMatch(/Path=\//);
    expect(cookie.header).toMatch(/SameSite=lax/i);
    expect(await verifySessionToken(cookie.value!)).toEqual({ userId: user.id, tokenVersion: user.tokenVersion });
  });

  it("answers 401 for a wrong password, an unknown email and a deactivated account", async () => {
    await createUser({ email: "alice@x.test", password: await passwordHash() });
    await createUser({ email: "gone@x.test", password: await passwordHash(), isDeleted: true });
    const attempt = (email: string, password: string) =>
      login(jsonRequest("/api/auth/login", { method: "POST", body: { email, password } }));

    for (const [email, password] of [["alice@x.test", "nope"], ["nobody@x.test", PASSWORD], ["gone@x.test", PASSWORD]]) {
      const response = await attempt(email, password);
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ error: "Invalid credentials" });
      expect(response.headers.get("set-cookie")).toBeNull();
    }
  });

  it("rejects malformed bodies and rate-limited attempts", async () => {
    expect((await login(jsonRequest("/api/auth/login", { method: "POST", body: "{" }))).status).toBe(400);
    expect((await login(jsonRequest("/api/auth/login", { method: "POST", body: { email: "x" } }))).status).toBe(400);

    vi.mocked(loginLimiter.limit).mockResolvedValueOnce({ success: false, limit: 5, remaining: 0, reset: 0, pending: Promise.resolve() });
    const limited = await login(jsonRequest("/api/auth/login", { method: "POST", body: { email: "a@x.test", password: "pw" } }));
    expect(limited.status).toBe(429);
    expect(vi.mocked(loginLimiter.limit)).toHaveBeenCalledWith("a@x.test");
  });
});

describe("POST /api/auth/logout", () => {
  it("clears the cookie and revokes every session of the user", async () => {
    const user = await createUser();
    const cookie = await cookieFor(user);
    const response = await logout(jsonRequest("/api/auth/logout", { method: "POST", cookie }));
    expect(response.status).toBe(200);
    expect(sessionCookie(response).value).toBe("");
    expect(sessionCookie(response).header).toMatch(/Max-Age=0/i);
    expect(await verifySessionToken(cookie.split("=")[1])).toBeNull();
  });

  it("is harmless without a session", async () => {
    const response = await logout(jsonRequest("/api/auth/logout", { method: "POST" }));
    expect(response.status).toBe(200);
    expect(sessionCookie(response).value).toBe("");
  });
});

describe("GET /api/auth/me", () => {
  it("returns the signed-in user and the agencies they can open", async () => {
    const ws = await createWorkspace();
    const response = await me(jsonRequest("/api/auth/me", { cookie: await cookieFor(ws.client) }));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.user).toEqual({ id: ws.client.id, name: "Client", email: ws.client.email, avatarUrl: null, lastActiveAgencyId: null });
    expect(body.agencies).toEqual([expect.objectContaining({ slug: ws.agency.slug, agencyRole: null })]);
    expect(body.agencies[0]).not.toHaveProperty("anthropicApiKey");
  });

  it("answers 401 without a session", async () => {
    expect((await me(jsonRequest("/api/auth/me"))).status).toBe(401);
  });
});

describe("PATCH /api/auth/me", () => {
  it("renames without asking for the password", async () => {
    const user = await createUser({ name: "Old" });
    const response = await updateMe(jsonRequest("/api/auth/me", { method: "PATCH", cookie: await cookieFor(user), body: { name: "New" } }));
    expect(response.status).toBe(200);
    expect((await response.json()).user.name).toBe("New");
  });

  it("changes the email only with the current password, normalising it", async () => {
    const user = await createUser({ email: "old@x.test", password: await passwordHash() });
    const cookie = await cookieFor(user);
    const patch = (body: unknown) => updateMe(jsonRequest("/api/auth/me", { method: "PATCH", cookie, body }));

    expect((await patch({ email: "new@x.test" })).status).toBe(400);
    expect((await patch({ email: "new@x.test", currentPassword: "wrong" })).status).toBe(403);
    const ok = await patch({ email: " New@X.test ", currentPassword: PASSWORD });
    expect(ok.status).toBe(200);
    expect((await ok.json()).user.email).toBe("new@x.test");
  });

  it("refuses an email already in use and an empty update", async () => {
    await createUser({ email: "taken@x.test" });
    const user = await createUser({ password: await passwordHash() });
    const cookie = await cookieFor(user);
    const taken = await updateMe(jsonRequest("/api/auth/me", { method: "PATCH", cookie, body: { email: "taken@x.test", currentPassword: PASSWORD } }));
    expect(taken.status).toBe(409);
    expect((await updateMe(jsonRequest("/api/auth/me", { method: "PATCH", cookie, body: {} }))).status).toBe(400);
  });
});

describe("POST /api/auth/change-password", () => {
  it("replaces the password, revokes other sessions and re-issues this one", async () => {
    const user = await createUser({ password: await passwordHash() });
    const cookie = await cookieFor(user);
    const response = await changePassword(
      jsonRequest("/api/auth/change-password", { method: "POST", cookie, body: { currentPassword: PASSWORD, newPassword: "another strong one" } }),
    );
    expect(response.status).toBe(200);

    const [row] = await db.select().from(users).where(eq(users.id, user.id));
    expect(await verifyPassword(row.password, "another strong one")).toBe(true);
    expect(await verifySessionToken(cookie.split("=")[1])).toBeNull();
    const fresh = sessionCookie(response).value!;
    expect(await verifySessionToken(fresh)).toEqual({ userId: user.id, tokenVersion: user.tokenVersion + 1 });
  });

  it("rejects a wrong current password and a weak new one", async () => {
    const user = await createUser({ password: await passwordHash() });
    const cookie = await cookieFor(user);
    const post = (body: unknown) => changePassword(jsonRequest("/api/auth/change-password", { method: "POST", cookie, body }));
    expect((await post({ currentPassword: "wrong", newPassword: "another strong one" })).status).toBe(403);
    expect((await post({ currentPassword: PASSWORD, newPassword: "short" })).status).toBe(400);
    expect((await changePassword(jsonRequest("/api/auth/change-password", { method: "POST", body: {} }))).status).toBe(401);
  });
});
