import { NextResponse } from "next/server";
import { requireProjectAccess } from "@/lib/api-auth";
import { revokeInvite } from "@/lib/data/invites";
import { jsonError } from "@/lib/http";
import { canManageProjectMembers } from "@/lib/permissions";
import { uuidSchema } from "@/lib/schemas/common";

type Context = { params: Promise<{ agencySlug: string; projectSlug: string; inviteId: string }> };

/** Owners and the project's managers cancel an unused invite to this project; its link stops working at once. */
export async function DELETE(request: Request, { params }: Context) {
  const { agencySlug, projectSlug, inviteId } = await params;
  if (!uuidSchema.safeParse(inviteId).success) return jsonError(400, "Invalid invite id");
  const access = await requireProjectAccess(request, agencySlug, projectSlug);
  if (access.error) return access.error;
  if (!canManageProjectMembers(access.role)) return jsonError(403, "Forbidden");

  if (!(await revokeInvite({ agencyId: access.agency.id, projectId: access.project.id }, inviteId))) {
    return jsonError(404, "No pending invite with this id");
  }
  return NextResponse.json({ success: true });
}
