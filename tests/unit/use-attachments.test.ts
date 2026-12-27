import { describe, expect, it, vi } from "vitest";
import { upload } from "@vercel/blob/client";
import { uploadToTaskFolder } from "@/hooks/use-attachments";
import { uploadTokenOptions } from "@/lib/attachments";

vi.mock("@vercel/blob/client", () => ({ upload: vi.fn(async () => ({})) }));

const TASK = "20000000-0000-4000-a000-000000000001";

describe("uploadToTaskFolder", () => {
  it.each(["photo.png", "report v2.pdf", "a\\b.png", ".."])(
    "sends %s to a path that the server agrees to sign",
    async (name) => {
      await uploadToTaskFolder(TASK, "/api/upload", new File(["x"], name), "image/png");
      const [pathname] = vi.mocked(upload).mock.lastCall ?? [];
      expect(() => uploadTokenOptions(TASK, String(pathname))).not.toThrow();
    },
  );
});
