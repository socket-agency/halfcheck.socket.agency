import { describe, expect, it } from "vitest";
import { boardViewStorageKey, parseBoardPreference, withBoardView } from "@/lib/board-view";

describe("the stored view of a board", () => {
  it("shows columns until a person chooses lanes", () => {
    expect(parseBoardPreference(null).view).toBe("columns");
    expect(parseBoardPreference(withBoardView(null, "lanes")).view).toBe("lanes");
    expect(parseBoardPreference(withBoardView(withBoardView(null, "lanes"), "columns")).view).toBe("columns");
  });

  it("is kept per project", () => {
    expect(boardViewStorageKey("a")).not.toBe(boardViewStorageKey("b"));
  });

  it("ignores a broken or unknown stored value", () => {
    for (const stored of ["not json", "null", "[1]", '"lanes"', '{"view":"sideways"}']) {
      expect(parseBoardPreference(stored).view).toBe("columns");
    }
  });
});
