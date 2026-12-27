import { NextResponse } from "next/server";
import { setSessionCookie, signSessionToken } from "@/lib/auth";
import { isDataError } from "@/lib/data/errors";
import { acceptInvite } from "@/lib/data/invites";
import { dataErrorResponse, jsonError, parseJson } from "@/lib/http";
import { acceptInviteSchema } from "@/lib/schemas/member";

/**
 * Public: the link itself is the credential. It only ever creates a new
 * account, which is signed in with the password that its owner just chose.
 */
export async function POST(request: Request) {
  const body = await parseJson(request);
  if (body.error) return body.error;
  const parsed = acceptInviteSchema.safeParse(body.data);
  if (!parsed.success) return jsonError(400, "Choose a name and a password of at least 8 characters");

  try {
    const { token, ...account } = parsed.data;
    const accepted = await acceptInvite(token, account);
    const response = NextResponse.json({ next: accepted.landingPath });
    setSessionCookie(response, await signSessionToken(accepted.user));
    return response;
  } catch (err) {
    if (isDataError(err)) return dataErrorResponse(err);
    throw err;
  }
}
