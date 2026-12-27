import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jwtVerify } from "jose";
import { env } from "@/lib/env";

// Runs before every route, so it stays self-contained: no database, no shared auth
// module. It checks the cookie's signature only; route handlers and server
// components verify the token version against the user row.
const JWT_SECRET = new TextEncoder().encode(env.JWT_SECRET);
const SESSION_COOKIE = "session";

const publicPaths = ["/login", "/invite", "/api/auth/login", "/api/invites", "/api/mcp"];

const isPublic = (pathname: string) =>
  publicPaths.some((path) => pathname === path || pathname.startsWith(`${path}/`));

async function hasValidSignature(token: string | undefined): Promise<boolean> {
  if (!token) return false;
  try {
    await jwtVerify(token, JWT_SECRET);
    return true;
  } catch {
    return false;
  }
}

/** Where to send someone back after login: this request's path, unless it is the root
 *  or could be read as another origin (`//host`). */
function returnTo(request: NextRequest): string | null {
  const { pathname, search } = request.nextUrl;
  if (pathname === "/" || pathname.startsWith("//")) return null;
  return `${pathname}${search}`;
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (isPublic(pathname)) return NextResponse.next();

  if (await hasValidSignature(request.cookies.get(SESSION_COOKIE)?.value)) return NextResponse.next();

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const login = new URL("/login", request.url);
  const next = returnTo(request);
  if (next) login.searchParams.set("next", next);
  return NextResponse.redirect(login);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
