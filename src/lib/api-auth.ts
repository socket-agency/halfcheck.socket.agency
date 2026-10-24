import { NextResponse } from "next/server";
import { getSessionTokenFromRequest, verifySessionToken, type SessionPayload } from "@/lib/auth";
import { jsonError } from "@/lib/http";

/** Either the resolved context or a ready-made error response, never both. */
export type AuthResult<T> = (T & { error?: never }) | ({ [K in keyof T]?: never } & { error: NextResponse });

/** The signed-in user behind a route handler request, or a 401 to return as-is. */
export async function requireAuth(request: Request): Promise<AuthResult<{ session: SessionPayload }>> {
  const token = getSessionTokenFromRequest(request);
  const session = token ? await verifySessionToken(token) : null;
  if (!session) return { error: jsonError(401, "Unauthorized") };
  return { session };
}
