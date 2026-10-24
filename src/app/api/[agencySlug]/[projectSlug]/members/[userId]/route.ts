import { NextResponse } from "next/server";
import { requireProjectAccess } from "@/lib/api-auth";
import { isDataError } from "@/lib/data/errors";
import { removeProjectMember, updateProjectMemberRole } from "@/lib/data/members";
import { dataErrorResponse, jsonError, parseJson } from "@/lib/http";
import { canManageProjectMembers } from "@/lib/permissions";
import { uuidSchema } from "@/lib/schemas/common";
import { updateProjectMemberSchema } from "@/lib/schemas/member";

type Context = { params: Promise<{ agencySlug: string; projectSlug: string; userId: string }> };

async function requireManager(request: Request, context: Context) {
  const { agencySlug, projectSlug, userId } = await context.params;
  if (!uuidSchema.safeParse(userId).success) return { error: jsonError(400, "Invalid user id") };
  const access = await requireProjectAccess(request, agencySlug, projectSlug);
  if (access.error) return access;
  if (!canManageProjectMembers(access.role)) return { error: jsonError(403, "Forbidden") };
  return { ...access, userId };
}

export async function PATCH(request: Request, context: Context) {
  const access = await requireManager(request, context);
  if (access.error) return access.error;

  const body = await parseJson(request);
  if (body.error) return body.error;
  const parsed = updateProjectMemberSchema.safeParse(body.data);
  if (!parsed.success) return jsonError(400, parsed.error.issues[0].message);

  try {
    await updateProjectMemberRole(access.project.id, access.userId, parsed.data.role);
    return NextResponse.json({ userId: access.userId, role: parsed.data.role });
  } catch (err) {
    if (isDataError(err)) return dataErrorResponse(err);
    throw err;
  }
}

export async function DELETE(request: Request, context: Context) {
  const access = await requireManager(request, context);
  if (access.error) return access.error;

  if (!(await removeProjectMember(access.project.id, access.userId))) {
    return jsonError(404, "Not a member of this project");
  }
  return NextResponse.json({ success: true });
}
