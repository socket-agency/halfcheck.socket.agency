import { NextResponse } from "next/server";
import {
  clearSessionCookie,
  getSessionTokenFromRequest,
  invalidateUserSessions,
  verifySessionToken,
} from "@/lib/auth";

/** Signs out everywhere: the cookie is cleared and every session of the user is revoked. */
export async function POST(request: Request) {
  const token = getSessionTokenFromRequest(request);
  const session = token ? await verifySessionToken(token) : null;
  if (session) await invalidateUserSessions(session.userId);

  const response = NextResponse.json({ success: true });
  clearSessionCookie(response);
  return response;
}
