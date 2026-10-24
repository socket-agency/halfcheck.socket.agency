import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/api-auth";
import { listAccessibleAgencies } from "@/lib/data/agencies";
import { isDataError } from "@/lib/data/errors";
import { getCurrentUserById, updateProfile, verifyUserPassword } from "@/lib/data/users";
import { jsonError, parseJson } from "@/lib/http";
import { updateProfileSchema } from "@/lib/schemas/auth";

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
  const parsed = updateProfileSchema.safeParse(body.data);
  if (!parsed.success) return jsonError(400, parsed.error.issues[0].message);
  const { name, email, currentPassword } = parsed.data;

  if (email !== undefined && !(await verifyUserPassword(auth.session.userId, currentPassword!))) {
    return jsonError(403, "Current password is incorrect");
  }

  try {
    const user = await updateProfile(auth.session.userId, { name, email });
    if (!user) return jsonError(401, "Unauthorized");
    return NextResponse.json({ user });
  } catch (err) {
    if (isDataError(err) && err.code === "conflict") return jsonError(409, err.message);
    throw err;
  }
}
