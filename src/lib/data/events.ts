import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { taskEvents, users, type TaskEventType, type TaskTeam } from "@/db/schema";
import { teamLookupForTask } from "./shared";

export interface TaskEventWithActor {
  id: string;
  taskId: string;
  type: TaskEventType;
  oldValue: unknown;
  newValue: unknown;
  metadata: unknown;
  createdAt: string;
  actorId: string | null;
  /** Null for system events such as migrations. */
  actorName: string | null;
  actorTeam: TaskTeam | null;
}

/** The activity log of a task, oldest first; works for soft-deleted tasks too. */
export async function listTaskEvents(taskId: string): Promise<TaskEventWithActor[]> {
  const teamOf = await teamLookupForTask(taskId);
  const rows = await db
    .select({
      id: taskEvents.id,
      taskId: taskEvents.taskId,
      type: taskEvents.type,
      oldValue: taskEvents.oldValue,
      newValue: taskEvents.newValue,
      metadata: taskEvents.metadata,
      createdAt: taskEvents.createdAt,
      actorId: taskEvents.actorId,
      actorName: users.name,
    })
    .from(taskEvents)
    .leftJoin(users, eq(taskEvents.actorId, users.id))
    .where(eq(taskEvents.taskId, taskId))
    .orderBy(asc(taskEvents.createdAt), asc(taskEvents.id));
  return rows.map((row) => ({
    ...row,
    createdAt: row.createdAt.toISOString(),
    actorName: row.actorId === null ? null : row.actorName,
    actorTeam: teamOf(row.actorId),
  }));
}
