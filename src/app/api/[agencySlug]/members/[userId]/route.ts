import { NextResponse } from "next/server";
import { requireAgencyOwner } from "@/lib/api-auth";
import { isDataError } from "@/lib/data/errors";
import { removeAgencyMember, updateAgencyMemberRole } from "@/lib/data/members";
import { dataErrorResponse, jsonError, parseJson } from "@/lib/http";
import { uuidSchema } from "@/lib/schemas/common";
import { updateAgencyMemberSchema } from "@/lib/schemas/member";

type Context = { params: Promise<{ agencySlug: string; userId: string }> };

export async function PATCH(request: Request, { params }: Context) {
  const { agencySlug, userId } = await params;
  if (!uuidSchema.safeParse(userId).success) return jsonError(400, "Invalid user id");
  const access = await requireAgencyOwner(request, agencySlug);
  if (access.error) return access.error;

  const body = await parseJson(request);
  if (body.error) return body.error;
  const parsed = updateAgencyMemberSchema.safeParse(body.data);
  if (!parsed.success) return jsonError(400, parsed.error.issues[0].message);

  try {
    await updateAgencyMemberRole(access.agency.id, userId, parsed.data.role);
    return NextResponse.json({ userId, role: parsed.data.role });
  } catch (err) {
    if (isDataError(err)) return dataErrorResponse(err);
    throw err;
  }
}

/** Removes the membership only; the account itself is untouched. */
export async function DELETE(request: Request, { params }: Context) {
  const { agencySlug, userId } = await params;
  if (!uuidSchema.safeParse(userId).success) return jsonError(400, "Invalid user id");
  const access = await requireAgencyOwner(request, agencySlug);
  if (access.error) return access.error;

  try {
    if (!(await removeAgencyMember(access.agency.id, userId))) return jsonError(404, "Not a member of this agency");
    return NextResponse.json({ success: true });
  } catch (err) {
    if (isDataError(err)) return dataErrorResponse(err);
    throw err;
  }
}
