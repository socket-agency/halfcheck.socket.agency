import { cache } from "react";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import { SignJWT, jwtVerify } from "jose";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { users, type User } from "@/db/schema";
import { env } from "@/lib/env";
import type { CurrentUser } from "@/lib/types";

const JWT_SECRET = new TextEncoder().encode(env.JWT_SECRET);
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

export const SESSION_COOKIE = "session";

/** Cookie attributes shared by whoever sets the session (login) or clears it (logout). */
export const sessionCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
  path: "/",
  maxAge: SESSION_TTL_SECONDS,
} as const;

/** Route handlers attach the session to their own response. */
export function setSessionCookie(response: NextResponse, token: string): void {
  response.cookies.set(SESSION_COOKIE, token, sessionCookieOptions);
}

export function clearSessionCookie(response: NextResponse): void {
  response.cookies.set(SESSION_COOKIE, "", { ...sessionCookieOptions, maxAge: 0 });
}

/**
 * Who is signed in. Roles are deliberately absent: they depend on the agency
 * or project being accessed and are resolved per request from memberships.
 */
export interface SessionPayload {
  userId: string;
  tokenVersion: number;
}

export async function signSessionToken(user: Pick<User, "id" | "tokenVersion">): Promise<string> {
  return new SignJWT({ userId: user.id, tokenVersion: user.tokenVersion } satisfies SessionPayload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(JWT_SECRET);
}

function isSessionPayload(value: unknown): value is SessionPayload {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as SessionPayload).userId === "string" &&
    typeof (value as SessionPayload).tokenVersion === "number"
  );
}

/** Validates the signature, then the user's current token version and liveness. */
export async function verifySessionToken(token: string): Promise<SessionPayload | null> {
  if (!token) return null;
  let payload: unknown;
  try {
    ({ payload } = await jwtVerify(token, JWT_SECRET, { algorithms: ["HS256"] }));
  } catch {
    return null;
  }
  if (!isSessionPayload(payload)) return null;

  const [user] = await db
    .select({ tokenVersion: users.tokenVersion })
    .from(users)
    .where(and(eq(users.id, payload.userId), eq(users.isDeleted, false)))
    .limit(1);
  if (!user || user.tokenVersion !== payload.tokenVersion) return null;
  return { userId: payload.userId, tokenVersion: payload.tokenVersion };
}

/** Reads the session cookie straight from a `Request`, so route handlers need no `next/headers`. */
export function getSessionTokenFromRequest(request: Request): string | null {
  const header = request.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name !== SESSION_COOKIE) continue;
    const value = rest.join("=");
    if (!value) return null;
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }
  return null;
}

/** Server Components only: the session behind the incoming request's cookies. */
export async function readSessionFromCookies(): Promise<SessionPayload | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return token ? verifySessionToken(token) : null;
}

/** Server Components only; memoised per request so layouts and pages share one lookup. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await readSessionFromCookies();
  if (!session) return null;
  const [user] = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      avatarUrl: users.avatarUrl,
      lastActiveAgencyId: users.lastActiveAgencyId,
    })
    .from(users)
    .where(and(eq(users.id, session.userId), eq(users.isDeleted, false)))
    .limit(1);
  return user ?? null;
});

/** Bumps the token version so every outstanding session of the user stops verifying. */
export async function invalidateUserSessions(userId: string): Promise<void> {
  await db
    .update(users)
    .set({ tokenVersion: sql`${users.tokenVersion} + 1` })
    .where(eq(users.id, userId));
}
