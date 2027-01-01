import { describe, expect, it } from "vitest";
import { dragAnnouncements } from "@/lib/drag-announcements";

const tasks = [
  { id: "3f2c", title: "Fix the login form", status: "todo" as const },
  { id: "9a1b", title: "Write the docs", status: "in_progress" as const },
];
const announce = dragAnnouncements(tasks);
const active = { id: "3f2c" };

describe("what a screen reader hears during a drag", () => {
  it("names the task that was picked up", () => {
    expect(announce.onDragStart({ active })).toBe('Picked up "Fix the login form".');
  });

  it("names the column that the task is over", () => {
    expect(announce.onDragOver({ active, over: { id: "in_review" } })).toBe('"Fix the login form" is over the column In Review.');
  });

  it("names the task and the column when the task is over another task", () => {
    expect(announce.onDragOver({ active, over: { id: "9a1b" } })).toBe('"Fix the login form" is over "Write the docs" in the column In Progress.');
  });

  it("does not name a task as being over itself", () => {
    expect(announce.onDragOver({ active, over: { id: "3f2c" } })).toBe('"Fix the login form" is at its own place in the column To Do.');
    expect(announce.onDragEnd({ active, over: { id: "3f2c" } })).toBe('"Fix the login form" was dropped at its own place and stays where it was.');
  });

  it("says when the task is over no column", () => {
    expect(announce.onDragOver({ active, over: null })).toBe('"Fix the login form" is over no column.');
  });

  it("names the column of the drop", () => {
    expect(announce.onDragEnd({ active, over: { id: "done" } })).toBe('"Fix the login form" was dropped in the column Done.');
    expect(announce.onDragEnd({ active, over: { id: "9a1b" } })).toBe('"Fix the login form" was dropped at "Write the docs" in the column In Progress.');
  });

  it("says that a drop outside the board moves nothing", () => {
    expect(announce.onDragEnd({ active, over: null })).toBe('"Fix the login form" was dropped outside the columns and stays where it was.');
  });

  it("says that a cancelled drag moves nothing", () => {
    expect(announce.onDragCancel({ active, over: null })).toBe('Moving "Fix the login form" was cancelled.');
  });

  it("never reads an id aloud", () => {
    const unknown = { id: "77aa-unknown" };
    const heard = [
      announce.onDragStart({ active: unknown }),
      announce.onDragOver({ active: unknown, over: { id: "5bb0-gone" } }),
      announce.onDragEnd({ active: unknown, over: { id: "5bb0-gone" } }),
      announce.onDragCancel({ active: unknown, over: null }),
    ].join(" ");
    expect(heard).not.toMatch(/77aa|5bb0/);
  });
});

describe("what a screen reader hears during a drag in lanes", () => {
  const inLanes = dragAnnouncements(tasks, () => "API");

  it("names the lane with the column", () => {
    expect(inLanes.onDragStart({ active })).toBe('Picked up "Fix the login form" in the lane API.');
    expect(inLanes.onDragOver({ active, over: { id: "done@api" } })).toBe('"Fix the login form" is over the column Done of the lane API.');
    expect(inLanes.onDragOver({ active, over: { id: "9a1b" } })).toBe(
      '"Fix the login form" is over "Write the docs" in the column In Progress of the lane API.',
    );
    expect(inLanes.onDragOver({ active, over: active })).toBe('"Fix the login form" is at its own place in the column To Do of the lane API.');
    expect(inLanes.onDragEnd({ active, over: { id: "done@api" } })).toBe('"Fix the login form" was dropped in the column Done of the lane API.');
  });

  it("says that a task outside its lane moves nowhere", () => {
    expect(inLanes.onDragOver({ active, over: null })).toBe('"Fix the login form" is outside its lane, API.');
    expect(inLanes.onDragEnd({ active, over: null })).toBe(
      '"Fix the login form" was dropped outside its lane, API, and stays where it was.',
    );
  });
});
