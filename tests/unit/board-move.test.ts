import { describe, expect, it } from "vitest";
import { applyMoveLocally, computeMove } from "@/lib/board-move";

const col = (...ids: string[]) => ids.map((id) => ({ id }));

describe("computeMove", () => {
  it("lands after the hovered card when dragging down within a column", () => {
    expect(
      computeMove({
        taskId: "a",
        fromStatus: "todo",
        target: { status: "todo", overTaskId: "c" },
        visibleTargetColumn: col("a", "b", "c", "d"),
      }),
    ).toEqual({ status: "todo", afterId: "c" });
  });

  it("lands before the hovered card when dragging up within a column", () => {
    expect(
      computeMove({
        taskId: "d",
        fromStatus: "todo",
        target: { status: "todo", overTaskId: "b" },
        visibleTargetColumn: col("a", "b", "c", "d"),
      }),
    ).toEqual({ status: "todo", afterId: "a" });
  });

  it("moves to the top when dragging up onto the first card", () => {
    expect(
      computeMove({
        taskId: "c",
        fromStatus: "todo",
        target: { status: "todo", overTaskId: "a" },
        visibleTargetColumn: col("a", "b", "c"),
      }),
    ).toEqual({ status: "todo", afterId: null });
  });

  it("inserts before the hovered card when crossing columns", () => {
    expect(
      computeMove({
        taskId: "x",
        fromStatus: "todo",
        target: { status: "done", overTaskId: "b" },
        visibleTargetColumn: col("a", "b"),
      }),
    ).toEqual({ status: "done", afterId: "a" });
    expect(
      computeMove({
        taskId: "x",
        fromStatus: "todo",
        target: { status: "done", overTaskId: "a" },
        visibleTargetColumn: col("a", "b"),
      }),
    ).toEqual({ status: "done", afterId: null });
  });

  it("appends to the end when dropped on the column itself", () => {
    expect(
      computeMove({
        taskId: "x",
        fromStatus: "todo",
        target: { status: "done", overTaskId: null },
        visibleTargetColumn: col("a", "b"),
      }),
    ).toEqual({ status: "done", afterId: "b" });
    expect(
      computeMove({
        taskId: "a",
        fromStatus: "todo",
        target: { status: "todo", overTaskId: null },
        visibleTargetColumn: col("a", "b"),
      }),
    ).toEqual({ status: "todo", afterId: "b" });
  });

  it("yields a null anchor for an empty column", () => {
    expect(
      computeMove({
        taskId: "x",
        fromStatus: "todo",
        target: { status: "in_review", overTaskId: null },
        visibleTargetColumn: [],
      }),
    ).toEqual({ status: "in_review", afterId: null });
  });

  it("only ever names visible cards, so hidden tasks are left to the server", () => {
    // Column really holds a, h1, b, h2, c but h1/h2 are filtered out of view.
    const move = computeMove({
      taskId: "c",
      fromStatus: "todo",
      target: { status: "todo", overTaskId: "a" },
      visibleTargetColumn: col("a", "b", "c"),
    });
    expect(move).toEqual({ status: "todo", afterId: null });
  });

  it("is a no-op when dropped onto itself", () => {
    expect(
      computeMove({
        taskId: "b",
        fromStatus: "todo",
        target: { status: "todo", overTaskId: "b" },
        visibleTargetColumn: col("a", "b", "c"),
      }),
    ).toBeNull();
  });
});

describe("applyMoveLocally", () => {
  const tasks = [
    { id: "a", status: "todo", position: 1000 },
    { id: "h", status: "todo", position: 2000 },
    { id: "b", status: "todo", position: 3000 },
    { id: "d", status: "done", position: 1000 },
  ] as const;

  it("places the task between its anchor and the anchor's successor in the full column", () => {
    const next = applyMoveLocally([...tasks], "b", { status: "todo", afterId: "a" });
    const b = next.find((t) => t.id === "b")!;
    expect(b.status).toBe("todo");
    expect(b.position).toBeGreaterThan(1000);
    expect(b.position).toBeLessThan(2000);
  });

  it("places the task at the top or bottom of the target column", () => {
    const top = applyMoveLocally([...tasks], "d", { status: "todo", afterId: null }).find((t) => t.id === "d")!;
    expect(top.status).toBe("todo");
    expect(top.position).toBeLessThan(1000);

    const bottom = applyMoveLocally([...tasks], "a", { status: "done", afterId: "d" }).find((t) => t.id === "a")!;
    expect(bottom.status).toBe("done");
    expect(bottom.position).toBeGreaterThan(1000);
  });

  it("does not mutate the input and keeps other tasks untouched", () => {
    const input = tasks.map((t) => ({ ...t }));
    const next = applyMoveLocally(input, "a", { status: "done", afterId: null });
    expect(input).toEqual(tasks.map((t) => ({ ...t })));
    expect(next.filter((t) => t.id !== "a")).toEqual(tasks.filter((t) => t.id !== "a").map((t) => ({ ...t })));
  });
});
