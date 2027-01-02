import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ApiKeysPanel } from "@/app/(workspace)/[agencySlug]/api-keys/_components/api-keys-panel";

const textFor = (showsSessions: boolean) =>
  renderToStaticMarkup(createElement(ApiKeysPanel, { agencySlug: "acme", initialKeys: [], mcpUrl: "https://board.test/api/mcp", showsSessions }))
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ");

describe("ApiKeysPanel", () => {
  it("says how a Claude Code session gets its comments, and where the instructions are", () => {
    const text = textFor(true);
    expect(text).toContain("A Claude Code session can record itself on the board and get the comments");
    expect(text).toContain("two small programs on your computer");
    expect(text).toContain("agent/claude-code/README.md");
  });

  it("tells a person who is only a client nothing about sessions", () => {
    const text = textFor(false);
    expect(text).toContain("Connecting an assistant");
    expect(text).not.toMatch(/session|claude-code/i);
  });
});
