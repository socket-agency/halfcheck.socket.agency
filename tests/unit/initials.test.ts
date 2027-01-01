import { describe, expect, it } from "vitest";
import { initials } from "@/lib/initials";

describe("initials", () => {
  it("takes the first letter of the first and last word", () => {
    expect(initials("Mykola Solodukha")).toBe("MS");
    expect(initials("Jean-Luc Picard Jr")).toBe("JJ");
  });

  it("uses a single letter for one-word names and upper-cases it", () => {
    expect(initials("alice")).toBe("A");
  });

  it("keeps an emoji at the start of a word whole", () => {
    expect(initials("\u{1F680} Rocket")).toBe("\u{1F680}R");
  });

  it("ignores surrounding whitespace and falls back to a question mark", () => {
    expect(initials("  bob   smith ")).toBe("BS");
    expect(initials("   ")).toBe("?");
    expect(initials("")).toBe("?");
  });
});
