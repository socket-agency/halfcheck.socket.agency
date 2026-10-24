import { NextResponse } from "next/server";
import { BlobNotFoundError, head } from "@vercel/blob";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { requireTaskAccess } from "@/lib/api-auth";
import {
  ALLOWED_CONTENT_TYPES,
  MAX_ATTACHMENT_BYTES,
  attachmentPathPrefix,
  blobPathname,
  uploadTokenOptions,
  type AllowedContentType,
} from "@/lib/attachments";
import { listAttachments, registerAttachment } from "@/lib/data/attachments";
import { isDataError } from "@/lib/data/errors";
import { dataErrorResponse, jsonError, parseJson } from "@/lib/http";
import { registerAttachmentSchema } from "@/lib/schemas/attachment";

type Context = { params: Promise<{ agencySlug: string; projectSlug: string; id: string }> };

export async function GET(request: Request, { params }: Context) {
  const { agencySlug, projectSlug, id } = await params;
  const access = await requireTaskAccess(request, agencySlug, projectSlug, id);
  if (access.error) return access.error;
  return NextResponse.json({ attachments: await listAttachments(id) });
}

const isHandshake = (body: unknown): body is HandleUploadBody =>
  typeof body === "object" && body !== null && typeof (body as { type?: unknown }).type === "string";

const isAllowedType = (type: string): type is AllowedContentType =>
  (ALLOWED_CONTENT_TYPES as readonly string[]).includes(type);

/**
 * One route, two steps of a client upload: the token handshake the Blob SDK performs
 * before uploading, then the registration the browser sends once the upload finished.
 * Anyone who can see the task can attach files to it.
 */
export async function POST(request: Request, { params }: Context) {
  const { agencySlug, projectSlug, id } = await params;
  const access = await requireTaskAccess(request, agencySlug, projectSlug, id);
  if (access.error) return access.error;

  const body = await parseJson(request);
  if (body.error) return body.error;

  if (isHandshake(body.data)) {
    try {
      const result = await handleUpload({
        body: body.data,
        request,
        onBeforeGenerateToken: async (pathname) => uploadTokenOptions(id, pathname),
        // Registration happens through the second POST: this webhook never fires in local dev.
        onUploadCompleted: async () => {},
      });
      return NextResponse.json(result);
    } catch (err) {
      return jsonError(400, err instanceof Error ? err.message : "Upload rejected");
    }
  }

  const parsed = registerAttachmentSchema.safeParse(body.data);
  if (!parsed.success) return jsonError(400, "Invalid attachment data", parsed.error.flatten());

  const prefix = attachmentPathPrefix(id);
  const claimedPath = blobPathname(parsed.data.url);
  if (claimedPath === null || !claimedPath.startsWith(prefix)) {
    return jsonError(400, "The file must be a store URL under this task");
  }

  // Everything persisted about the blob comes from the store, including the URL: that is
  // what the uniqueness check compares, so a query string or fragment cannot sidestep it.
  let stored: Awaited<ReturnType<typeof head>>;
  try {
    stored = await head(parsed.data.url);
  } catch (err) {
    if (err instanceof BlobNotFoundError) return jsonError(404, "File not found in storage");
    throw err;
  }
  if (!stored.pathname.startsWith(prefix)) return jsonError(400, "The file must be a store URL under this task");
  if (!isAllowedType(stored.contentType)) return jsonError(400, "This file type is not allowed");
  if (stored.size > MAX_ATTACHMENT_BYTES) return jsonError(400, "The file is too large");

  try {
    const attachment = await registerAttachment(id, access.session.userId, {
      url: stored.url,
      pathname: stored.pathname,
      filename: parsed.data.filename,
      contentType: stored.contentType,
      size: stored.size,
    });
    return NextResponse.json({ attachment }, { status: 201 });
  } catch (err) {
    if (isDataError(err)) return dataErrorResponse(err);
    throw err;
  }
}
