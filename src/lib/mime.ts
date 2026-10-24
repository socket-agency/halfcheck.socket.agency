import type { AllowedContentType } from "@/lib/attachments";

const BY_EXTENSION: Record<string, AllowedContentType> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  pdf: "application/pdf",
  txt: "text/plain",
  csv: "text/csv",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

/**
 * The content type to upload a file as. Browsers leave `File.type` empty (or
 * say `application/octet-stream`) for pasted and some dropped files, so fall
 * back to the extension; null means the server would reject it anyway.
 */
export function inferContentType(filename: string, declared?: string | null): string | null {
  const known = declared?.trim();
  if (known && known !== "application/octet-stream") return known;
  const dot = filename.lastIndexOf(".");
  if (dot < 0 || dot === filename.length - 1) return null;
  return BY_EXTENSION[filename.slice(dot + 1).toLowerCase()] ?? null;
}
