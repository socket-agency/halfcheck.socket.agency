import { describe, expect, it } from "vitest";
import {
  ALLOWED_CONTENT_TYPES,
  MAX_ATTACHMENT_BYTES,
  attachmentPathPrefix,
  blobPathname,
  isVercelBlobUrl,
} from "@/lib/attachments";

const TASK = "20000000-0000-4000-a000-000000000001";

describe("isVercelBlobUrl", () => {
  it.each([
    "https://abc123xyz.public.blob.vercel-storage.com/tasks/x/file-abc.png",
    "https://store-1.private.blob.vercel-storage.com/tasks/x/file.pdf",
  ])("accepts a real store URL: %s", (url) => {
    expect(isVercelBlobUrl(url)).toBe(true);
  });

  it.each([
    "http://abc.public.blob.vercel-storage.com/f.png",
    "https://evil.example.com/?x=.blob.vercel-storage.com",
    "https://evil.example.com/.blob.vercel-storage.com/f.png",
    "https://abc.public.blob.vercel-storage.com.evil.example.com/f.png",
    "https://abc.public.blob.vercel-storage.com@evil.example.com/f.png",
    "https://evil.example.com#abc.public.blob.vercel-storage.com",
    "https://blob.vercel-storage.com/f.png",
    "https://abc.staging.blob.vercel-storage.com/f.png",
    "https://abc.public.blob.vercel-storage.com",
    "https://abc.public.blob.vercel-storage.com/",
    "https://user:pw@abc.public.blob.vercel-storage.com/f.png",
    "not a url",
    "",
  ])("rejects %s", (url) => {
    expect(isVercelBlobUrl(url)).toBe(false);
  });
});

describe("attachmentPathPrefix", () => {
  it("scopes uploads to the task folder", () => {
    expect(attachmentPathPrefix(TASK)).toBe(`tasks/${TASK}/`);
  });
});

describe("limits", () => {
  it("keeps the upload policy the client token and the registration share", () => {
    expect(MAX_ATTACHMENT_BYTES).toBe(10 * 1024 * 1024);
    expect(ALLOWED_CONTENT_TYPES).toContain("image/png");
    expect(ALLOWED_CONTENT_TYPES).toContain("application/pdf");
    expect(ALLOWED_CONTENT_TYPES).not.toContain("text/html");
    expect(ALLOWED_CONTENT_TYPES).not.toContain("image/svg+xml");
  });
});

describe("blobPathname", () => {
  it("returns the decoded path for a store URL so it can be checked against the task prefix", () => {
    expect(blobPathname(`https://abc.public.blob.vercel-storage.com/tasks/${TASK}/report%20v2-x1.pdf`)).toBe(
      `tasks/${TASK}/report v2-x1.pdf`,
    );
  });

  it("is null for anything that is not a store URL", () => {
    expect(blobPathname("https://evil.example.com/tasks/x/f.pdf")).toBeNull();
  });
});
