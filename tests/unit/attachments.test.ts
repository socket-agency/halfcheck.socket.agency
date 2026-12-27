import { describe, expect, it } from "vitest";
import {
  ALLOWED_CONTENT_TYPES,
  MAX_ATTACHMENT_BYTES,
  attachmentBlobPath,
  attachmentPathPrefix,
  blobPathname,
  downloadHeaders,
  isVercelBlobUrl,
  uploadTokenOptions,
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

describe("attachmentBlobPath", () => {
  it.each([
    ["shot.png", "shot.png"],
    ["report v2.pdf", "report v2.pdf"],
    ["../other-task/shot.png", "shot.png"],
    ["../../secrets/shot.png", "shot.png"],
    ["/etc/passwd", "passwd"],
    ["C:\\Users\\me\\shot.png", "shot.png"],
    ["nested/dir/", "file"],
    ["..", "file"],
    [".", "file"],
  ])("keeps %s inside the task folder", (filename, stored) => {
    expect(attachmentBlobPath(TASK, filename)).toBe(`tasks/${TASK}/${stored}`);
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

describe("uploadTokenOptions", () => {
  it("issues a token limited to the task folder with the shared size and type policy", () => {
    expect(uploadTokenOptions(TASK, `tasks/${TASK}/photo.png`)).toEqual({
      allowedContentTypes: [...ALLOWED_CONTENT_TYPES],
      maximumSizeInBytes: MAX_ATTACHMENT_BYTES,
      addRandomSuffix: true,
    });
  });

  it.each([`tasks/other/photo.png`, `photo.png`, `../tasks/${TASK}/photo.png`, `tasks/${TASK}`, `tasks/${TASK}/../other/photo.png`, `tasks/${TASK}/..`, `tasks/${TASK}/sub/photo.png`])(
    "refuses to sign an upload outside the task folder: %s",
    (pathname) => {
      expect(() => uploadTokenOptions(TASK, pathname)).toThrow(/task folder/);
    },
  );
});

describe("downloadHeaders", () => {
  it("serves images inline inside a sandbox so a crafted file cannot script the app origin", () => {
    expect(downloadHeaders({ contentType: "image/png", filename: "a b.png" })).toEqual({
      "Content-Type": "image/png",
      "Content-Disposition": "inline; filename*=UTF-8''a%20b.png",
      "Content-Security-Policy": "sandbox; default-src 'none'",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=3600",
    });
  });

  it("forces a download for everything else", () => {
    const headers = downloadHeaders({ contentType: "application/pdf", filename: "r.pdf" });
    expect(headers["Content-Disposition"]).toBe("attachment; filename*=UTF-8''r.pdf");
    expect(headers["Content-Security-Policy"]).toBe("sandbox; default-src 'none'");
    expect(headers["X-Content-Type-Options"]).toBe("nosniff");
  });
});
