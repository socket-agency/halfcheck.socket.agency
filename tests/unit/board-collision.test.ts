import { describe, expect, it } from "vitest";
import type { CollisionDetection } from "@dnd-kit/core";
import { boardCollision } from "@/lib/board-collision";

type Args = Parameters<CollisionDetection>[0];
type Box = { id: string; left: number; top: number; width: number; height: number; status?: string };

const rect = ({ left, top, width, height }: Box) => ({
  left,
  top,
  width,
  height,
  right: left + width,
  bottom: top + height,
});

function args(boxes: Box[], pointer: { x: number; y: number } | null, dragged: Box): Args {
  return {
    active: { id: dragged.id },
    collisionRect: rect(dragged),
    droppableRects: new Map(boxes.map((box) => [box.id, rect(box)])),
    droppableContainers: boxes.map((box) => ({
      id: box.id,
      data: { current: box.status ? { task: { id: box.id, status: box.status } } : undefined },
    })),
    pointerCoordinates: pointer,
  } as unknown as Args;
}

const column = (id: string, left: number): Box => ({ id, left, top: 100, width: 280, height: 800 });
const card = (id: string, status: string, left: number, top: number): Box => ({
  id,
  status,
  left: left + 8,
  top,
  width: 264,
  height: 90,
});

const todoCards = [card("t1", "todo", 300, 150), card("t2", "todo", 300, 250)];
const board = [column("backlog", 0), column("todo", 300), column("in_progress", 600), ...todoCards];

describe("boardCollision", () => {
  it("chooses an empty column under the pointer over the cards of the neighbouring column", () => {
    const dragged = { ...card("t1", "todo", 560, 150) };
    const hits = boardCollision(args(board, { x: 690, y: 190 }, dragged));
    expect(hits[0]?.id).toBe("in_progress");
  });

  it("chooses the card under the pointer over its column", () => {
    const dragged = card("x", "backlog", 300, 240);
    const hits = boardCollision(args(board, { x: 440, y: 290 }, dragged));
    expect(hits[0]?.id).toBe("t2");
  });

  it("chooses the nearest card of the column when the pointer is in the gap between cards", () => {
    const dragged = card("x", "backlog", 300, 235);
    const hits = boardCollision(args(board, { x: 440, y: 244 }, dragged));
    expect(hits[0]?.id).toBe("t2");
  });

  it("never chooses a card from another column than the column under the pointer", () => {
    const dragged = card("x", "backlog", 20, 150);
    const hits = boardCollision(args(board, { x: 270, y: 190 }, dragged));
    expect(hits[0]?.id).toBe("backlog");
  });

  it("chooses the column, which appends, when a card from elsewhere is dropped below the last card", () => {
    const dragged = card("x", "backlog", 300, 600);
    const hits = boardCollision(args(board, { x: 440, y: 640 }, dragged));
    expect(hits[0]?.id).toBe("todo");
  });

  it("leaves the last card where it is when it is dropped into the blank space below itself", () => {
    const dragged = card("t2", "todo", 300, 420);
    const hits = boardCollision(args(board, { x: 440, y: 460 }, dragged));
    expect(hits[0]?.id).toBe("t2");
  });

  it("leaves a card where it is when it is dropped into the gap next to its own slot", () => {
    const dragged = card("t1", "todo", 300, 160);
    const hits = boardCollision(args(board, { x: 440, y: 244 }, dragged));
    expect(hits[0]?.id).toBe("t1");
  });

  it("falls back to the closest corners for a keyboard drag, which has no pointer", () => {
    const dragged = card("x", "todo", 300, 160);
    const hits = boardCollision(args(board, null, dragged));
    expect(hits[0]?.id).toBe("t1");
  });
});

describe("boardCollision in lanes", () => {
  const cell = (status: string, left: number): Box => ({ id: `${status}@api`, left, top: 100, width: 280, height: 200 });
  const lane = [cell("backlog", 0), cell("todo", 300), cell("in_progress", 600), ...todoCards];
  const dragged = card("t1", "todo", 300, 150);

  it("chooses the empty cell under the pointer", () => {
    expect(boardCollision(args(lane, { x: 690, y: 190 }, dragged))[0]?.id).toBe("in_progress@api");
  });

  it("chooses the cell, which appends, when a card from elsewhere is dropped below the last card of the cell", () => {
    const tall = lane.map((box) => (box.id === "todo@api" ? { ...box, height: 400 } : box));
    expect(boardCollision(args(tall, { x: 440, y: 450 }, card("x", "backlog", 300, 420)))[0]?.id).toBe("todo@api");
  });

  it("chooses the nearest place of the lane between two cells", () => {
    expect(boardCollision(args(lane, { x: 590, y: 190 }, { ...dragged, left: 590 }))[0]?.id).toBe("in_progress@api");
  });

  it("chooses nothing when the pointer is above or below the lane", () => {
    expect(boardCollision(args(lane, { x: 690, y: 420 }, dragged))).toEqual([]);
    expect(boardCollision(args(lane, { x: 690, y: 60 }, dragged))).toEqual([]);
  });

  it("finds the closest place for a keyboard drag, which has no pointer", () => {
    expect(boardCollision(args(lane, null, { ...dragged, top: 160 }))[0]?.id).toBe("t1");
  });
});
