import { get } from "@vercel/blob";
import { requireTaskAccess } from "@/lib/api-auth";
import { downloadHeaders } from "@/lib/attachments";
import { getAttachment } from "@/lib/data/attachments";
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

  const stored = await get(attachment.url, { access: "private" });
  if (!stored || stored.statusCode !== 200) return jsonError(404, "File not found in storage");
  return new Response(stored.stream, { headers: downloadHeaders(attachment) });
}
