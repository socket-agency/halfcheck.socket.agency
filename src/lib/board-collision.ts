import { closestCorners, pointerWithin, type CollisionDetection } from "@dnd-kit/core";
import { taskStatuses, type TaskStatus } from "@/db/schema";

const isColumn = (id: unknown): id is TaskStatus =>
  typeof id === "string" && (taskStatuses as readonly string[]).includes(id);

export const boardCollision: CollisionDetection = (args) => {
  const underPointer = pointerWithin(args);
  if (underPointer.length === 0 || !args.pointerCoordinates) return closestCorners(args);

  const cardsUnderPointer = underPointer.filter((hit) => !isColumn(hit.id));
  if (cardsUnderPointer.length > 0) return cardsUnderPointer;

  const column = underPointer[0];
  const cardsOfColumn = args.droppableContainers.filter(
    (container) => container.data.current?.task?.status === column.id,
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
