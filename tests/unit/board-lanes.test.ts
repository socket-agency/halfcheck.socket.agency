import { describe, expect, it } from "vitest";
import { cellId, groupingByFeature, groupingByRepository, groupingBySession, groupIntoLanes, leftOutNote, parseCellId } from "@/lib/board-lanes";
import { withFeatureColors } from "@/lib/feature-view";
import { withColors } from "@/lib/repository-view";
import type { TaskStatus } from "@/lib/types";

const repositories = withColors([
  { id: "api", name: "API" },
  { id: "web", name: "Web" },
]);

type Card = { id: string; repositoryId: string | null };
const card = (id: string, repositoryId: string | null): Card => ({ id, repositoryId });
const columns = new Map<TaskStatus, Card[]>([
  ["todo", [card("w1", "web"), card("a1", "api"), card("g1", null), card("w2", "web")]],
  ["done", [card("a2", "api")]],
]);
const idsIn = (lane: ReturnType<typeof groupIntoLanes<Card>>[number], status: TaskStatus) =>
  lane.cells.get(status)?.map(({ id }) => id) ?? [];

describe("groupIntoLanes", () => {
  it("makes one lane per repository in the order of the list, and General last", () => {
    const lanes = groupIntoLanes(columns, groupingByRepository(repositories));
    expect(lanes.map(({ entry }) => entry.name)).toEqual(["API", "Web", "General"]);
  });

  it("keeps the order of each column inside a lane", () => {
    const [api, web, general] = groupIntoLanes(columns, groupingByRepository(repositories));
    expect(idsIn(web, "todo")).toEqual(["w1", "w2"]);
    expect(idsIn(api, "todo")).toEqual(["a1"]);
    expect(idsIn(api, "done")).toEqual(["a2"]);
    expect(idsIn(general, "todo")).toEqual(["g1"]);
  });

  it("counts the tasks of a lane over all its columns, and keeps a lane without tasks", () => {
    const lanes = groupIntoLanes(new Map([["todo", [card("a1", "api")]], ["done", [card("a2", "api")]]]), groupingByRepository(repositories));
    expect(lanes.map(({ count }) => count)).toEqual([2, 0, 0]);
  });

  it("shows only the lanes that the filter names", () => {
    const names = (filter: string[]) => groupIntoLanes(columns, groupingByRepository(repositories, filter)).map(({ entry }) => entry.name);
    expect(names(["web"])).toEqual(["Web"]);
    expect(names(["none", "api"])).toEqual(["API", "General"]);
  });

  it("puts a task of a repository that this tab does not know yet into General", () => {
    const lanes = groupIntoLanes(new Map([["todo", [card("n1", "new")]]]), groupingByRepository(repositories));
    expect(idsIn(lanes[2], "todo")).toEqual(["n1"]);
  });
});

describe("the grouping by feature", () => {
  const features = withFeatureColors([
    { id: "login", name: "Login", finishedAt: null },
    { id: "old", name: "Old search", finishedAt: "2027-01-01T00:00:00Z" },
    { id: "checkout", name: "Checkout", finishedAt: null },
  ]);
  type Grouped = { id: string; featureId: string | null };
  const grouped = new Map<TaskStatus, Grouped[]>([
    ["todo", [{ id: "c1", featureId: "checkout" }, { id: "o1", featureId: "old" }, { id: "n1", featureId: null }, { id: "c2", featureId: "checkout" }]],
    ["done", [{ id: "l1", featureId: "login" }]],
  ]);
  const lanesOf = (shownIds?: string[]) => groupIntoLanes(grouped, groupingByFeature(features, shownIds));
  const names = (shownIds?: string[]) => lanesOf(shownIds).map(({ entry }) => entry.name);
  const cardsIn = (lanes: ReturnType<typeof lanesOf>) =>
    lanes.map(({ cells }) => [...cells.values()].flat().map(({ id }) => id));

  it("makes one lane per open feature in the order of the list, and No feature last", () => {
    expect(names()).toEqual(["Login", "Checkout", "No feature"]);
    expect(cardsIn(lanesOf())).toEqual([["l1"], ["c1", "c2"], ["n1"]]);
  });

  it("puts a task of a finished feature in no lane, also when the filter names that feature", () => {
    expect(cardsIn(lanesOf()).flat()).not.toContain("o1");
    expect(lanesOf(["old"])).toEqual([]);
    expect(groupingByFeature(features).laneIdOf({ featureId: "old" })).toBeNull();
  });

  it("shows only the lanes that the filter names", () => {
    expect(names(["checkout"])).toEqual(["Checkout"]);
    expect(names(["none", "login"])).toEqual(["Login", "No feature"]);
  });

  it("puts a task of a feature that the page does not know yet under No feature", () => {
    expect(groupingByFeature(features).laneIdOf({ featureId: "new" })).toBe("none");
  });
});

describe("the grouping by session", () => {
  const sessions = [
    { id: "s1", name: "Build search" },
    { id: "s2", name: "Fix login" },
  ];
  type Grouped = { id: string; sessionId: string | null };
  const grouped = new Map<TaskStatus, Grouped[]>([
    ["todo", [{ id: "b1", sessionId: "s2" }, { id: "e1", sessionId: "ended" }, { id: "n1", sessionId: null }]],
    ["done", [{ id: "a1", sessionId: "s1" }, { id: "b2", sessionId: "s2" }]],
  ]);
  const shown = (shownIds?: string[]) =>
    groupIntoLanes(grouped, groupingBySession(sessions, shownIds)).map(({ entry, cells }) => [entry.name, [...cells.values()].flat().map(({ id }) => id)]);

  it("makes one lane per session in the order of the list, and leaves no task out", () => {
    expect(shown()).toEqual([["Build search", ["a1"]], ["Fix login", ["b1", "b2"]], ["No running session", ["e1", "n1"]]]);
  });

  it("shows only the lanes that the filter names, and the last lane for an ended session", () => {
    const names = (shownIds: string[]) => shown(shownIds).map(([name]) => name);
    expect(names(["s2"])).toEqual(["Fix login"]);
    expect(names(["none"])).toEqual(["No running session"]);
    expect(names(["ended", "s1"])).toEqual(["Build search", "No running session"]);
  });

  it("gives a new task nothing, because a person cannot set the session", () => {
    expect(groupingBySession(sessions).fieldsOfNewTask("s1")).toEqual({});
  });
});

describe("the note about tasks that the lanes leave out", () => {
  const features = withFeatureColors([
    { id: "login", name: "Login", finishedAt: null },
    { id: "old", name: "Old search", finishedAt: "2027-01-01T00:00:00Z" },
    { id: "older", name: "Older search", finishedAt: "2027-01-01T00:00:00Z" },
  ]);
  const tasksOf = (...featureIds: (string | null)[]) => featureIds.map((featureId) => ({ featureId }));

  it("counts the tasks of all finished features", () => {
    expect(leftOutNote(tasksOf("old", "login", "older", null, "old"), groupingByFeature(features))).toBe(
      "3 tasks of finished features are not shown here. They are in the Columns view.",
    );
  });

  it("speaks of one task in the singular", () => {
    expect(leftOutNote(tasksOf("old", null), groupingByFeature(features))).toBe(
      "1 task of a finished feature is not shown here. It is in the Columns view.",
    );
  });

  it("is absent when every task has a lane", () => {
    expect(leftOutNote(tasksOf("login", null, "unknown"), groupingByFeature(features))).toBeNull();
    expect(leftOutNote([card("n1", "new"), card("g1", null)], groupingByRepository(repositories))).toBeNull();
  });

  it("is absent when the filter leaves no lane, which has a note of its own", () => {
    expect(leftOutNote(tasksOf("old"), groupingByFeature(features, ["old"]))).toBeNull();
  });
});

describe("the fields of a new task in a lane", () => {
  it("names only the repository in a lane of a repository", () => {
    const { fieldsOfNewTask } = groupingByRepository(repositories);
    expect(fieldsOfNewTask("api")).toEqual({ repositoryId: "api" });
    expect(fieldsOfNewTask("none")).toEqual({ repositoryId: null });
  });

  it("names only the feature in a lane of a feature", () => {
    const { fieldsOfNewTask } = groupingByFeature([]);
    expect(fieldsOfNewTask("login")).toEqual({ featureId: "login" });
    expect(fieldsOfNewTask("none")).toEqual({ featureId: null });
  });
});

describe("the drop target of a cell", () => {
  it("names the column, and the lane when the board has lanes", () => {
    expect(parseCellId(cellId("todo"))).toEqual({ status: "todo", laneId: null });
    expect(parseCellId(cellId("todo", "api"))).toEqual({ status: "todo", laneId: "api" });
  });

  it("is never taken for a card", () => {
    expect(parseCellId("3f2c4a70-0000-4000-a000-000000000000")).toBeNull();
    expect(parseCellId("nowhere@api")).toBeNull();
    expect(parseCellId(7)).toBeNull();
  });
});
