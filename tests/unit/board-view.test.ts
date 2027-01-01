import { describe, expect, it } from "vitest";
import {
  availableViews,
  boardViewStorageKey,
  markStoredLanesScript,
  parseBoardPreference,
  shownView,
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

  it("remembers the choice of the view by feature", () => {
    expect(parseBoardPreference(withBoardView(null, "features")).view).toBe("features");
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
    const both = withLaneCollapsed(withLaneCollapsed(null, "lanes", "api", true), "lanes", "none", true);
    expect(parseBoardPreference(both).collapsedLanes).toEqual(["api", "none"]);
    expect(parseBoardPreference(withLaneCollapsed(both, "lanes", "api", false)).collapsedLanes).toEqual(["none"]);
  });

  it("keeps the view and the collapsed lanes apart", () => {
    const stored = withLaneCollapsed(withBoardView(null, "lanes"), "lanes", "api", true);
    expect(parseBoardPreference(stored)).toEqual({ view: "lanes", collapsedLanes: ["api"], collapsedFeatures: [] });
    expect(parseBoardPreference(withBoardView(stored, "columns"))).toEqual({ view: "columns", collapsedLanes: ["api"], collapsedFeatures: [] });
  });

  it("keeps the collapsed lanes of each view apart, because General and No feature have the same id", () => {
    const general = withLaneCollapsed(null, "lanes", "none", true);
    expect(parseBoardPreference(general)).toMatchObject({ collapsedLanes: ["none"], collapsedFeatures: [] });
    const both = withLaneCollapsed(general, "features", "login", true);
    expect(parseBoardPreference(both)).toMatchObject({ collapsedLanes: ["none"], collapsedFeatures: ["login"] });
    expect(parseBoardPreference(withLaneCollapsed(both, "features", "login", false))).toMatchObject({
      collapsedLanes: ["none"],
      collapsedFeatures: [],
    });
  });

  it("reads a value that was stored before the view by feature", () => {
    expect(parseBoardPreference('{"view":"lanes","collapsedLanes":["api"]}')).toEqual({
      view: "lanes",
      collapsedLanes: ["api"],
      collapsedFeatures: [],
    });
  });

  it("does not store a lane twice and ignores what is not a list of names", () => {
    const twice = withLaneCollapsed(withLaneCollapsed(null, "lanes", "api", true), "lanes", "api", true);
    expect(parseBoardPreference(twice).collapsedLanes).toEqual(["api"]);
    expect(parseBoardPreference('{"collapsedLanes":"api"}').collapsedLanes).toEqual([]);
    expect(parseBoardPreference('{"collapsedLanes":["api",7]}').collapsedLanes).toEqual(["api"]);
  });
});

describe("the views that a board offers", () => {
  it("offers lanes only with repositories, and the view by feature only with an open feature", () => {
    expect(availableViews(false, false)).toEqual(["columns"]);
    expect(availableViews(true, false)).toEqual(["columns", "lanes"]);
    expect(availableViews(false, true)).toEqual(["columns", "features"]);
    expect(availableViews(true, true)).toEqual(["columns", "lanes", "features"]);
  });

  it("shows columns in place of a chosen view that the board does not offer", () => {
    expect(shownView("features", ["columns", "lanes"])).toBe("columns");
    expect(shownView("lanes", ["columns", "features"])).toBe("columns");
    expect(shownView("features", ["columns", "features"])).toBe("features");
  });
});

describe("the keys of the view switch", () => {
  const all = availableViews(true, true);

  it("goes to the next view on a bare arrow key and around at the end", () => {
    expect(viewAfterKey({ key: "ArrowRight" }, "columns", all)).toBe("lanes");
    expect(viewAfterKey({ key: "ArrowRight" }, "lanes", all)).toBe("features");
    expect(viewAfterKey({ key: "ArrowRight" }, "features", all)).toBe("columns");
    expect(viewAfterKey({ key: "ArrowLeft" }, "columns", all)).toBe("features");
    expect(viewAfterKey({ key: "Enter" }, "lanes", all)).toBeNull();
  });

  it("passes over a view that the board does not offer", () => {
    expect(viewAfterKey({ key: "ArrowRight" }, "columns", ["columns", "features"])).toBe("features");
    expect(viewAfterKey({ key: "ArrowLeft" }, "columns", ["columns", "lanes"])).toBe("lanes");
  });

  it("leaves an arrow key that is pressed with a modifier to the browser", () => {
    for (const held of ["altKey", "ctrlKey", "metaKey", "shiftKey"]) {
      expect(viewAfterKey({ key: "ArrowLeft", [held]: true }, "lanes", all)).toBeNull();
    }
  });
});

describe("the script that marks stored lanes before the first paint", () => {
  function markAfter(stored: string | null, views: Parameters<typeof markStoredLanesScript>[1]) {
    const board = { dataset: {} as Record<string, string> };
    const storage = { getItem: (key: string) => (key === boardViewStorageKey("p") ? stored : null) };
    new Function("localStorage", "document", markStoredLanesScript("p", views))(storage, { currentScript: { parentElement: board } });
    return board.dataset.storedView;
  }

  it("marks the board when the stored view has lanes", () => {
    const all = availableViews(true, true);
    expect(markAfter(withBoardView(null, "lanes"), all)).toBe("lanes");
    expect(markAfter(withBoardView(null, "features"), all)).toBe("features");
  });

  it("leaves the columns in sight when they are what the board shows", () => {
    const all = availableViews(true, true);
    for (const stored of [null, "not json", "null", withBoardView(null, "columns")]) expect(markAfter(stored, all)).toBeUndefined();
    expect(markAfter(withBoardView(null, "features"), availableViews(true, false))).toBeUndefined();
    expect(markAfter(withBoardView(null, "lanes"), availableViews(false, true))).toBeUndefined();
  });

  it("cannot be ended by the text of a project id", () => {
    const script = markStoredLanesScript("</script><b>", availableViews(true, true));
    expect(script).not.toContain("<");
    expect(script).toContain("\\u003c/script");
  });
});
