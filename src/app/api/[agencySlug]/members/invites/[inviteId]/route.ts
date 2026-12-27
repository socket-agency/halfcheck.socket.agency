import { NextResponse } from "next/server";
import { requireAgencyOwner } from "@/lib/api-auth";
import { revokeInvite } from "@/lib/data/invites";
import { jsonError } from "@/lib/http";
import { uuidSchema } from "@/lib/schemas/common";

type Context = { params: Promise<{ agencySlug: string; inviteId: string }> };

/** Owners cancel an unused invite to the agency team; its link stops working at once. */
export async function DELETE(request: Request, { params }: Context) {
  const { agencySlug, inviteId } = await params;
  if (!uuidSchema.safeParse(inviteId).success) return jsonError(400, "Invalid invite id");
  const access = await requireAgencyOwner(request, agencySlug);
  if (access.error) return access.error;

  if (!(await revokeInvite({ agencyId: access.agency.id, projectId: null }, inviteId))) {
    return jsonError(404, "No pending invite with this id");
  }
  return NextResponse.json({ success: true });
}
