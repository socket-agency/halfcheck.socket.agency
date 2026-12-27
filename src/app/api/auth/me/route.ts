import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/api-auth";
import { listAccessibleAgencies } from "@/lib/data/agencies";
import { getCurrentUserById, updateProfile } from "@/lib/data/users";
import { jsonError, parseJson } from "@/lib/http";
import { updateProfileSchema } from "@/lib/schemas/auth";

const EMAIL_IS_FIXED =
  "Your sign-in email cannot be changed here yet. A change needs a confirmation link sent to the new address, and this site cannot send it yet.";

export async function GET(request: Request) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;

  const [user, agencies] = await Promise.all([
    getCurrentUserById(auth.session.userId),
    listAccessibleAgencies(auth.session.userId),
  ]);
  if (!user) return jsonError(401, "Unauthorized");
  return NextResponse.json({ user, agencies });
}

export async function PATCH(request: Request) {
  const auth = await requireAuth(request);
  if (auth.error) return auth.error;

  const body = await parseJson(request);
  if (body.error) return body.error;
  if (typeof body.data === "object" && body.data !== null && "email" in body.data) {
    return jsonError(403, EMAIL_IS_FIXED);
  }
  const parsed = updateProfileSchema.safeParse(body.data);
  if (!parsed.success) return jsonError(400, "Enter a name");

  const user = await updateProfile(auth.session.userId, parsed.data);
  if (!user) return jsonError(401, "Unauthorized");
  return NextResponse.json({ user });
}
