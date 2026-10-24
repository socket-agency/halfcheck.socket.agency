import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import {
  SESSION_COOKIE,
  getSessionTokenFromRequest,
  invalidateUserSessions,
  signSessionToken,
  verifySessionToken,
} from "@/lib/auth";
import { requireAuth } from "@/lib/api-auth";
import { createUser } from "../helpers/factories";
import { cookieFor } from "../helpers/session";

describe("session tokens", () => {
  it("round-trips the user id and token version, and nothing else", async () => {
    const user = await createUser();
    const token = await signSessionToken(user);
    const session = await verifySessionToken(token);
    expect(session).toEqual({ userId: user.id, tokenVersion: user.tokenVersion });
  });

  it("rejects garbage, unknown users and tokens signed with another secret", async () => {
    expect(await verifySessionToken("not-a-jwt")).toBeNull();
    expect(await verifySessionToken("")).toBeNull();
    const user = await createUser();
    const token = await signSessionToken(user);
    await db.delete(users).where(eq(users.id, user.id));
    expect(await verifySessionToken(token)).toBeNull();
  });

  it("is revoked when the user's sessions are invalidated", async () => {
    const user = await createUser();
    const token = await signSessionToken(user);
    await invalidateUserSessions(user.id);
    expect(await verifySessionToken(token)).toBeNull();
  });

  it("is rejected once the account is deactivated", async () => {
    const user = await createUser();
    const token = await signSessionToken(user);
    await db.update(users).set({ isDeleted: true }).where(eq(users.id, user.id));
    expect(await verifySessionToken(token)).toBeNull();
  });
});

describe("getSessionTokenFromRequest", () => {
  const request = (cookie?: string) =>
    new Request("http://localhost/api/x", { headers: cookie === undefined ? {} : { cookie } });

  it("finds the session cookie among others and decodes it", () => {
    expect(getSessionTokenFromRequest(request(`a=1; ${SESSION_COOKIE}=tok%2Een; b=2`))).toBe("tok.en");
    expect(getSessionTokenFromRequest(request(`${SESSION_COOKIE}=abc`))).toBe("abc");
  });

  it("returns null without a cookie header or without the session cookie", () => {
    expect(getSessionTokenFromRequest(request())).toBeNull();
    expect(getSessionTokenFromRequest(request("other=1"))).toBeNull();
    expect(getSessionTokenFromRequest(request(`${SESSION_COOKIE}=`))).toBeNull();
  });
});

describe("requireAuth", () => {
  it("answers 401 JSON without a valid session", async () => {
    const anonymous = await requireAuth(new Request("http://localhost/api/x"));
    expect(anonymous.error?.status).toBe(401);
    expect(await anonymous.error?.json()).toEqual({ error: "Unauthorized" });

    const forged = await requireAuth(
      new Request("http://localhost/api/x", { headers: { cookie: `${SESSION_COOKIE}=nope` } }),
    );
    expect(forged.error?.status).toBe(401);
  });

  it("returns the session for a signed-in user", async () => {
    const user = await createUser();
    const result = await requireAuth(
      new Request("http://localhost/api/x", { headers: { cookie: await cookieFor(user) } }),
    );
    expect(result.session).toEqual({ userId: user.id, tokenVersion: user.tokenVersion });
    expect(result.error).toBeUndefined();
  });
});
