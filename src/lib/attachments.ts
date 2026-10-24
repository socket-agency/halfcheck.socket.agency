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
