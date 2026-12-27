import { requireTaskAccess } from "@/lib/api-auth";
import { downloadHeaders } from "@/lib/attachments";
import { getAttachment, readStoredFile } from "@/lib/data/attachments";
import { jsonError } from "@/lib/http";
import { uuidSchema } from "@/lib/schemas/common";

type Context = { params: Promise<{ agencySlug: string; projectSlug: string; id: string; attachmentId: string }> };

/** Proxies the private blob so the store token never reaches the browser. */
export async function GET(request: Request, { params }: Context) {
  const { agencySlug, projectSlug, id, attachmentId } = await params;
  if (!uuidSchema.safeParse(attachmentId).success) return jsonError(400, "Invalid attachment id");
  const access = await requireTaskAccess(request, agencySlug, projectSlug, id);
  if (access.error) return access.error;

  const attachment = await getAttachment(id, attachmentId);
  if (!attachment) return jsonError(404, "Attachment not found");

  const file = await readStoredFile(attachment);
  if (!file) return jsonError(404, "File not found in storage");
  return new Response(file, { headers: downloadHeaders(attachment) });
}
