/** Upload policy shared by the client token handshake, registration and MCP. */

export const ALLOWED_CONTENT_TYPES = [
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "application/pdf",
  "text/plain",
  "text/csv",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
] as const;
export type AllowedContentType = (typeof ALLOWED_CONTENT_TYPES)[number];

export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

/** Every blob of a task lives under this prefix; the upload token is limited to it. */
export const attachmentPathPrefix = (taskId: string): string => `tasks/${taskId}/`;

const PATH_SEPARATORS = /[\\/]/;
const UNNAMED_FILE = "file";
const isPlainSegment = (segment: string): boolean =>
  segment !== "" && segment !== "." && segment !== ".." && !PATH_SEPARATORS.test(segment);

export function attachmentBlobPath(taskId: string, filename: string): string {
  const lastSegment = filename.split(PATH_SEPARATORS).pop() ?? "";
  return `${attachmentPathPrefix(taskId)}${isPlainSegment(lastSegment) ? lastSegment : UNNAMED_FILE}`;
}

// `<storeId>.public|private.blob.vercel-storage.com` and nothing else: the
// file route sends the store token to whatever host the URL names.
const BLOB_HOST = /^[a-z0-9-]+\.(public|private)\.blob\.vercel-storage\.com$/;

/** True only for an `https` URL on a Vercel Blob store host with a non-empty path and no credentials. */
export function isVercelBlobUrl(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  return (
    parsed.protocol === "https:" &&
    parsed.username === "" &&
    parsed.password === "" &&
    BLOB_HOST.test(parsed.hostname) &&
    parsed.pathname.length > 1
  );
}

/** The blob's pathname (without the leading slash) for a valid store URL, else `null`. */
export function blobPathname(url: string): string | null {
  if (!isVercelBlobUrl(url)) return null;
  return decodeURIComponent(new URL(url).pathname.slice(1));
}

/** Client token policy for one upload: refuses any destination outside the task folder. */
export function uploadTokenOptions(taskId: string, pathname: string) {
  const prefix = attachmentPathPrefix(taskId);
  if (!pathname.startsWith(prefix) || !isPlainSegment(pathname.slice(prefix.length))) {
    throw new Error("Uploads must go to the task folder");
  }
  return {
    allowedContentTypes: [...ALLOWED_CONTENT_TYPES],
    maximumSizeInBytes: MAX_ATTACHMENT_BYTES,
    addRandomSuffix: true,
  };
}

/**
 * Response headers for serving a stored file from the app origin. Images render inline
 * but sandboxed; everything else downloads. Nothing served here may run scripts.
 */
export function downloadHeaders(attachment: { contentType: string; filename: string }): Record<string, string> {
  const disposition = attachment.contentType.startsWith("image/") ? "inline" : "attachment";
  return {
    "Content-Type": attachment.contentType,
    "Content-Disposition": `${disposition}; filename*=UTF-8''${encodeURIComponent(attachment.filename)}`,
    "Content-Security-Policy": "sandbox; default-src 'none'",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "private, max-age=3600",
  };
}
