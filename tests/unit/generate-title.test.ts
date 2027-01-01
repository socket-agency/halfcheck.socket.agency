import { describe, expect, it, vi } from "vitest";
import { generateText } from "ai";
import { generateConversationTitle } from "@/lib/ai/generate-title";
import { setConversationTitle } from "@/lib/data/conversations";

vi.mock("ai", async (importOriginal) => ({ ...(await importOriginal<typeof import("ai")>()), generateText: vi.fn() }));
vi.mock("@/lib/data/conversations", () => ({ setConversationTitle: vi.fn() }));

describe("generateConversationTitle", () => {
  it("never cuts an emoji in half when it shortens the title", async () => {
    vi.mocked(generateText).mockResolvedValue({ text: `a${"\u{1F680}".repeat(200)}` } as Awaited<ReturnType<typeof generateText>>);
    await generateConversationTitle("chat", "What is next?");
    const [, title] = vi.mocked(setConversationTitle).mock.calls[0];
    expect(title.isWellFormed()).toBe(true);
    expect(Array.from(title)).toHaveLength(120);
  });
});
