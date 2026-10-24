import { NextResponse } from "next/server";
import { requireAgencyAccess } from "@/lib/api-auth";
import { deleteConversation } from "@/lib/data/conversations";
import { jsonError } from "@/lib/http";
import { uuidSchema } from "@/lib/schemas/common";

type Context = { params: Promise<{ agencySlug: string; id: string }> };

export async function DELETE(request: Request, { params }: Context) {
  const { agencySlug, id } = await params;
  if (!uuidSchema.safeParse(id).success) return jsonError(400, "Invalid conversation id");
  const access = await requireAgencyAccess(request, agencySlug);
  if (access.error) return access.error;

  const deleted = await deleteConversation(access.agency.id, access.session.userId, id);
  if (!deleted) return jsonError(404, "Conversation not found");
  return NextResponse.json({ success: true });
}
