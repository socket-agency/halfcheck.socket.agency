import { describe, expect, it } from "vitest";
import { ALLOWED_CONTENT_TYPES } from "@/lib/attachments";
import { inferContentType } from "@/lib/mime";

describe("inferContentType", () => {
  it("keeps a declared type the browser already knows", () => {
    expect(inferContentType("photo.png", "image/png")).toBe("image/png");
  });

  it("maps the extension when the browser declared nothing or the generic octet-stream", () => {
    expect(inferContentType("notes.csv", "")).toBe("text/csv");
    expect(inferContentType("notes.csv", null)).toBe("text/csv");
    expect(inferContentType("report.DOCX", "application/octet-stream")).toBe(
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
    expect(inferContentType("photo.JPG")).toBe("image/jpeg");
  });

  it("only ever returns a type the server accepts", () => {
    for (const name of ["a.png", "a.jpeg", "a.gif", "a.webp", "a.pdf", "a.txt", "a.csv", "a.doc", "a.docx", "a.xlsx"]) {
      const type = inferContentType(name);
      expect(type, name).not.toBeNull();
      expect(ALLOWED_CONTENT_TYPES).toContain(type);
    }
  });

  it("returns null for unknown or missing extensions", () => {
    expect(inferContentType("archive.zip")).toBeNull();
    expect(inferContentType("README")).toBeNull();
    expect(inferContentType("weird.")).toBeNull();
  });
});
