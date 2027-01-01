import { describe, expect, it } from "vitest";
import {
  boardViewStorageKey,
  markStoredLanesScript,
  parseBoardPreference,
  viewAfterKey,
  withBoardView,
  withLaneCollapsed,
} from "@/lib/board-view";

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

describe("the stored collapsed lanes of a board", () => {
  it("remembers each collapsed lane until it is opened again", () => {
    const both = withLaneCollapsed(withLaneCollapsed(null, "api", true), "none", true);
    expect(parseBoardPreference(both).collapsedLanes).toEqual(["api", "none"]);
    expect(parseBoardPreference(withLaneCollapsed(both, "api", false)).collapsedLanes).toEqual(["none"]);
  });

  it("keeps the view and the collapsed lanes apart", () => {
    const stored = withLaneCollapsed(withBoardView(null, "lanes"), "api", true);
    expect(parseBoardPreference(stored)).toEqual({ view: "lanes", collapsedLanes: ["api"] });
    expect(parseBoardPreference(withBoardView(stored, "columns"))).toEqual({ view: "columns", collapsedLanes: ["api"] });
  });

  it("does not store a lane twice and ignores what is not a list of names", () => {
    const twice = withLaneCollapsed(withLaneCollapsed(null, "api", true), "api", true);
    expect(parseBoardPreference(twice).collapsedLanes).toEqual(["api"]);
    expect(parseBoardPreference('{"collapsedLanes":"api"}').collapsedLanes).toEqual([]);
    expect(parseBoardPreference('{"collapsedLanes":["api",7]}').collapsedLanes).toEqual(["api"]);
  });
});

describe("the keys of the view switch", () => {
  it("goes to the next view on a bare arrow key and around at the end", () => {
    expect(viewAfterKey({ key: "ArrowRight" }, "columns")).toBe("lanes");
    expect(viewAfterKey({ key: "ArrowLeft" }, "lanes")).toBe("columns");
    expect(viewAfterKey({ key: "ArrowRight" }, "lanes")).toBe("columns");
    expect(viewAfterKey({ key: "Enter" }, "lanes")).toBeNull();
  });

  it("leaves an arrow key that is pressed with a modifier to the browser", () => {
    for (const held of ["altKey", "ctrlKey", "metaKey", "shiftKey"]) {
      expect(viewAfterKey({ key: "ArrowLeft", [held]: true }, "lanes")).toBeNull();
    }
  });
});

describe("the script that marks stored lanes before the first paint", () => {
  it("cannot be ended by the text of a project id", () => {
    const script = markStoredLanesScript("</script><b>");
    expect(script).not.toContain("<");
    expect(script).toContain("\\u003c/script");
  });
});
