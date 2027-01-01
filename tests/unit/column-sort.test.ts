import { describe, expect, it } from "vitest";
import { columnSortLabels, columnSorts, parseColumnSorts, sortColumn, withColumnSort } from "@/lib/column-sort";
import type { FilterableTask } from "@/lib/task-filters";

const task = (title: string, over: Partial<FilterableTask>): FilterableTask => ({
  id: title,
  projectId: "p",
  title,
  description: null,
  status: "todo",
  priority: "medium",
  team: "agency",
  assignedTo: null,
  repositoryId: null,
  featureId: null,
  position: 0,
  dueDate: null,
  reviewsPassed: [],
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
  ...over,
});

const titles = (tasks: FilterableTask[]) => tasks.map((item) => item.title);

const column = [
  task("low, dragged first", { priority: "low", position: 1000, dueDate: "2026-03-01", createdAt: "2026-01-03T00:00:00Z", updatedAt: "2026-01-04T00:00:00Z" }),
  task("urgent, dragged second", { priority: "urgent", position: 2000, createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-09T00:00:00Z" }),
  task("high, dragged third", { priority: "high", position: 3000, dueDate: "2026-02-01", createdAt: "2026-01-05T00:00:00Z", updatedAt: "2026-01-05T00:00:00Z" }),
];

describe("sortColumn", () => {
  it("keeps the dragged order in manual mode", () => {
    expect(titles(sortColumn([...column].reverse(), "manual"))).toEqual(titles(column));
  });

  it("puts the most pressing priority first", () => {
    expect(titles(sortColumn(column, "priority"))).toEqual(["urgent, dragged second", "high, dragged third", "low, dragged first"]);
  });

  it("puts the nearest due date first and tasks without a date last", () => {
    expect(titles(sortColumn(column, "dueDate"))).toEqual(["high, dragged third", "low, dragged first", "urgent, dragged second"]);
  });

  it("puts the newest task first", () => {
    expect(titles(sortColumn(column, "newest"))).toEqual(["high, dragged third", "low, dragged first", "urgent, dragged second"]);
  });

  it("puts the most recently changed task first", () => {
    expect(titles(sortColumn(column, "updated"))).toEqual(["urgent, dragged second", "high, dragged third", "low, dragged first"]);
  });

  it("does not change the list that it was given", () => {
    const before = titles(column);
    sortColumn(column, "priority");
    expect(titles(column)).toEqual(before);
  });

  it("has a label for every order", () => {
    expect(Object.keys(columnSortLabels).sort()).toEqual([...columnSorts].sort());
  });
});

describe("stored column orders", () => {
  it("reads back what it stored and leaves the other columns manual", () => {
    const stored = withColumnSort(withColumnSort("", "todo", "priority"), "done", "updated");
    expect(parseColumnSorts(stored)).toEqual({ todo: "priority", done: "updated" });
  });

  it("forgets a column that goes back to manual", () => {
    const stored = withColumnSort(withColumnSort("", "todo", "priority"), "todo", "manual");
    expect(parseColumnSorts(stored)).toEqual({});
  });

  it("ignores a missing, broken or unknown stored value", () => {
    expect(parseColumnSorts(null)).toEqual({});
    expect(parseColumnSorts("not json")).toEqual({});
    expect(parseColumnSorts('{"todo":"sideways","nowhere":"priority","done":"newest"}')).toEqual({ done: "newest" });
    expect(parseColumnSorts("[1,2]")).toEqual({});
  });
});
