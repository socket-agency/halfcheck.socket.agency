import { describe, expect, it } from "vitest";
import * as boardMove from "@/lib/board-move";
import { applyMoveLocally, computeMove, moveBack, moveToNextColumn, restoreTask, wayBack } from "@/lib/board-move";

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

  it("names visible cards only when the caller does not know the full column", () => {
    const move = computeMove({
      taskId: "c",
      fromStatus: "todo",
      target: { status: "todo", overTaskId: "a" },
      visibleTargetColumn: col("a", "b", "c"),
    });
    expect(move).toEqual({ status: "todo", afterId: null });
  });

  it("stays below the hidden cards that precede the hovered card on a filtered board", () => {
    const move = computeMove({
      taskId: "c",
      fromStatus: "todo",
      target: { status: "todo", overTaskId: "a" },
      visibleTargetColumn: col("a", "b", "c"),
      fullTargetColumn: col("h0", "h1", "a", "h2", "b", "c"),
    });
    expect(move).toEqual({ status: "todo", afterId: "h1" });
  });

  it("lands directly above the hovered card when hidden cards sit between two visible cards", () => {
    const move = computeMove({
      taskId: "x",
      fromStatus: "backlog",
      target: { status: "todo", overTaskId: "b" },
      visibleTargetColumn: col("a", "b"),
      fullTargetColumn: col("a", "h1", "h2", "b"),
    });
    expect(move).toEqual({ status: "todo", afterId: "h2" });
  });

  it("ignores the dragged card when looking for the predecessor in the full column", () => {
    const move = computeMove({
      taskId: "c",
      fromStatus: "todo",
      target: { status: "todo", overTaskId: "b" },
      visibleTargetColumn: col("b", "c"),
      fullTargetColumn: col("h1", "c", "b"),
    });
    expect(move).toEqual({ status: "todo", afterId: "h1" });
  });

  it("goes to the bottom of the full column when dropped on a column whose cards are all hidden", () => {
    const move = computeMove({
      taskId: "x",
      fromStatus: "backlog",
      target: { status: "todo", overTaskId: null },
      visibleTargetColumn: [],
      fullTargetColumn: col("h1", "h2"),
    });
    expect(move).toEqual({ status: "todo", afterId: "h2" });
  });

  it("follows the last visible card when dropped on a filtered column that shows cards", () => {
    const move = computeMove({
      taskId: "x",
      fromStatus: "backlog",
      target: { status: "todo", overTaskId: null },
      visibleTargetColumn: col("a"),
      fullTargetColumn: col("h1", "a", "h2"),
    });
    expect(move).toEqual({ status: "todo", afterId: "a" });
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

  it("goes below every card at the same position when it follows the last of them", () => {
    const place = { status: "todo" as const, createdAt: "2026-01-01T00:00:00.000Z" };
    const column = [
      { ...place, id: "b", position: 1000 },
      { ...place, id: "a", position: 1000 },
      { ...place, id: "x", position: 9000, status: "done" as const },
    ];
    const moved = applyMoveLocally(column, "x", { status: "todo", afterId: "b" }).find((t) => t.id === "x")!;
    expect(moved.position).toBe(2000);
  });

  it("does not mutate the input and keeps other tasks untouched", () => {
    const input = tasks.map((t) => ({ ...t }));
    const next = applyMoveLocally(input, "a", { status: "done", afterId: null });
    expect(input).toEqual(tasks.map((t) => ({ ...t })));
    expect(next.filter((t) => t.id !== "a")).toEqual(tasks.filter((t) => t.id !== "a").map((t) => ({ ...t })));
  });
});

describe("mergeColumn", () => {
  const { mergeColumn } = boardMove;
  const base = [
    { id: "a", status: "todo" as const, position: 1000, title: "A" },
    { id: "b", status: "todo" as const, position: 2000, title: "B" },
    { id: "c", status: "done" as const, position: 1000, title: "C" },
  ];

  it("replaces rows the server returned and keeps everything else", () => {
    const merged = mergeColumn(base, [
      { id: "c", status: "todo" as const, position: 1500, title: "C" },
      { id: "b", status: "todo" as const, position: 2000, title: "B (server)" },
    ]);
    expect(merged.map((t) => `${t.id}:${t.status}:${t.position}:${t.title}`)).toEqual([
      "a:todo:1000:A",
      "b:todo:2000:B (server)",
      "c:todo:1500:C",
    ]);
  });

  it("appends rows the client has never seen and does not mutate the input", () => {
    const merged = mergeColumn(base, [{ id: "z", status: "todo" as const, position: 3000, title: "Z" }]);
    expect(merged.map((t) => t.id)).toEqual(["a", "b", "c", "z"]);
    expect(base).toHaveLength(3);
  });
});

describe("moveToNextColumn", () => {
  const board = [
    { id: "r1", status: "in_review" as const, position: 1000 },
    { id: "r2", status: "in_review" as const, position: 2000 },
    { id: "d2", status: "done" as const, position: 2000 },
    { id: "d1", status: "done" as const, position: 1000 },
    { id: "p1", status: "in_progress" as const, position: 1000 },
  ];

  it("puts the task at the top of the next column", () => {
    expect(moveToNextColumn(board, "r1")).toEqual({ status: "to_deploy", afterId: null });
    expect(moveToNextColumn(board, "p1")).toEqual({ status: "in_review", afterId: null });
  });

  it("moves nothing for a task in the last column or a task that is not on the board", () => {
    expect(moveToNextColumn(board, "d1")).toBeNull();
    expect(moveToNextColumn(board, "missing")).toBeNull();
  });
});

describe("wayBack", () => {
  const board = [
    { id: "b", status: "todo" as const, position: 2000 },
    { id: "a", status: "todo" as const, position: 1000 },
    { id: "c", status: "todo" as const, position: 3000 },
    { id: "x", status: "done" as const, position: 1500 },
  ];

  it("remembers the task's column and the cards above it, nearest first", () => {
    expect(wayBack(board, "c")).toEqual({ status: "todo", above: ["b", "a"] });
    expect(wayBack(board, "a")).toEqual({ status: "todo", above: [] });
  });

  it("orders cards at the same position by age and then by id, however the list is sorted", () => {
    const place = { status: "todo" as const, position: 1000 };
    const older = { ...place, id: "z", createdAt: "2026-01-01T00:00:00.000Z" };
    const first = { ...place, id: "a", createdAt: "2026-01-02T00:00:00.000Z" };
    const second = { ...place, id: "b", createdAt: "2026-01-02T00:00:00.000Z" };
    expect(wayBack([second, first, older], "b")).toEqual({ status: "todo", above: ["a", "z"] });
    expect(wayBack([first, older, second], "b")).toEqual({ status: "todo", above: ["a", "z"] });
  });

  it("gives nothing for a task that is not on the board", () => {
    expect(wayBack(board, "missing")).toBeNull();
  });

  it("carries the reason why a task is not live yet, there and back", () => {
    const waiting = [{ id: "w", status: "to_deploy" as const, position: 1000, deployNote: "No access" }];
    const way = wayBack(waiting, "w");
    expect(way).toEqual({ status: "to_deploy", above: [], deployNote: "No access" });
    expect(moveBack([], way!)).toEqual({ status: "to_deploy", afterId: null, deployNote: "No access" });
  });
});

describe("moveBack", () => {
  const way = { status: "in_review" as const, above: ["b", "a"] };

  it("puts the task after the nearest card that is still in its old column", () => {
    const board = [
      { id: "a", status: "in_review" as const, position: 1000 },
      { id: "b", status: "in_review" as const, position: 2000 },
    ];
    expect(moveBack(board, way)).toEqual({ status: "in_review", afterId: "b" });
  });

  it("skips a card that has left the column since", () => {
    const board = [
      { id: "a", status: "in_review" as const, position: 1000 },
      { id: "b", status: "done" as const, position: 2000 },
    ];
    expect(moveBack(board, way)).toEqual({ status: "in_review", afterId: "a" });
  });

  it("goes to the top when none of the cards above is left", () => {
    expect(moveBack([{ id: "b", status: "done" as const, position: 2000 }], way)).toEqual({
      status: "in_review",
      afterId: null,
    });
  });
});

describe("restoreTask", () => {
  it("puts one task back as it was and leaves every other task as it is now", () => {
    const now: { id: string; status: "in_review" | "done"; position: number }[] = [
      { id: "a", status: "done", position: 5000 },
      { id: "b", status: "done", position: 6000 },
    ];
    expect(restoreTask(now, { id: "a", status: "in_review", position: 1000 })).toEqual([
      { id: "a", status: "in_review", position: 1000 },
      { id: "b", status: "done", position: 6000 },
    ]);
  });
});

describe("computeMove inside a lane, where cards of other lanes sit between the lane's cards", () => {
  const fullTargetColumn = [{ id: "api1" }, { id: "web1" }, { id: "api2" }, { id: "web2" }];
  const visibleTargetColumn = [{ id: "api1" }, { id: "api2" }];
  const drop = (overTaskId: string | null) =>
    computeMove({ taskId: "moved", fromStatus: "todo", target: { status: "done", overTaskId }, visibleTargetColumn, fullTargetColumn });

  it("lands directly above the card that it is dropped on", () => {
    expect(drop("api2")).toEqual({ status: "done", afterId: "web1" });
  });

  it("lands directly after the last card of the lane when it is dropped below it", () => {
    expect(drop(null)).toEqual({ status: "done", afterId: "api2" });
  });
});
