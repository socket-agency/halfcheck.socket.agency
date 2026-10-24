import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/api-auth";
import { setSessionCookie, signSessionToken } from "@/lib/auth";
import { setPassword, verifyUserPassword } from "@/lib/data/users";
import { jsonError, parseJson } from "@/lib/http";
import { changePasswordSchema } from "@/lib/schemas/auth";

/** Changing the password signs out every other device and re-issues the current session. */
export async function POST(request: Request) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;

  const body = await parseJson(request);
  if (body.error) return body.error;
  const parsed = changePasswordSchema.safeParse(body.data);
  if (!parsed.success) return jsonError(400, parsed.error.issues[0].message);
  const { currentPassword, newPassword } = parsed.data;

  if (!(await verifyUserPassword(auth.session.userId, currentPassword))) {
    return jsonError(403, "Current password is incorrect");
  }

  const tokenVersion = await setPassword(auth.session.userId, newPassword);
  const response = NextResponse.json({ success: true });
  setSessionCookie(response, await signSessionToken({ id: auth.session.userId, tokenVersion }));
  return response;
}
