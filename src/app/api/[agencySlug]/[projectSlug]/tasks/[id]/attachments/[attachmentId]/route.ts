import { NextResponse } from "next/server";
import { requireTaskAccess } from "@/lib/api-auth";
import { getAttachment, removeAttachment } from "@/lib/data/attachments";
import { jsonError } from "@/lib/http";
import { canDeleteAttachment } from "@/lib/permissions";
import { uuidSchema } from "@/lib/schemas/common";

type Context = { params: Promise<{ agencySlug: string; projectSlug: string; id: string; attachmentId: string }> };

/** The uploader may always take their file back; otherwise whoever may edit the task. */
export async function DELETE(request: Request, { params }: Context) {
  const { agencySlug, projectSlug, id, attachmentId } = await params;
  if (!uuidSchema.safeParse(attachmentId).success) return jsonError(400, "Invalid attachment id");
  const access = await requireTaskAccess(request, agencySlug, projectSlug, id);
  if (access.error) return access.error;

  const attachment = await getAttachment(id, attachmentId);
  if (!attachment) return jsonError(404, "Attachment not found");
  const userId = access.session.userId;
  if (attachment.uploadedBy !== userId && !canDeleteAttachment(access.role, userId, access.task)) {
    return jsonError(403, "Forbidden");
  }

  await removeAttachment(id, attachmentId, userId);
  return NextResponse.json({ success: true });
}
