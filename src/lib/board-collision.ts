import { closestCorners, pointerWithin, type CollisionDetection } from "@dnd-kit/core";
import { parseCellId } from "@/lib/board-lanes";

type Collision = Parameters<CollisionDetection>[0];

function isPointerOutsideTheLane({ pointerCoordinates, droppableContainers, droppableRects }: Collision): boolean {
  if (!pointerCoordinates) return false;
  const cells = droppableContainers
    .filter(({ id }) => parseCellId(id)?.laneId != null)
    .flatMap(({ id }) => droppableRects.get(id) ?? []);
  if (cells.length === 0) return false;
  const { y } = pointerCoordinates;
  return y < Math.min(...cells.map(({ top }) => top)) || y > Math.max(...cells.map(({ bottom }) => bottom));
}

export const boardCollision: CollisionDetection = (args) => {
  if (isPointerOutsideTheLane(args)) return [];
  const underPointer = pointerWithin(args);
  if (underPointer.length === 0 || !args.pointerCoordinates) return closestCorners(args);

  const cardsUnderPointer = underPointer.filter((hit) => parseCellId(hit.id) === null);
  if (cardsUnderPointer.length > 0) return cardsUnderPointer;

  const column = underPointer[0];
  const status = parseCellId(column.id)?.status;
  const cardsOfColumn = args.droppableContainers.filter(
    (container) => container.data.current?.task?.status === status,
  );
  if (cardsOfColumn.length === 0) return [column];

  const bottomOf = (id: (typeof cardsOfColumn)[number]["id"]) => args.droppableRects.get(id)?.bottom ?? -Infinity;
  const lowestCard = cardsOfColumn.reduce((lowest, card) => (bottomOf(card.id) > bottomOf(lowest.id) ? card : lowest));
  if (args.pointerCoordinates.y > bottomOf(lowestCard.id)) {
    if (lowestCard.id !== args.active.id) return [column];
    return closestCorners({ ...args, droppableContainers: [lowestCard] });
  }
  return closestCorners({ ...args, droppableContainers: cardsOfColumn });
};
