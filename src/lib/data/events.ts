import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { taskEvents, users, type TaskEventType, type TaskTeam } from "@/db/schema";
import { namesOfSessions } from "./sessions";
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
  sessionNames?: Record<string, string>;
}

const sessionIdsIn = ({ type, oldValue, newValue }: Pick<TaskEventWithActor, "type" | "oldValue" | "newValue">): string[] =>
  type === "session_changed" ? [oldValue, newValue].filter((id) => typeof id === "string") : [];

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
    .orderBy(asc(taskEvents.seq));
  const namesById = await namesOfSessions(rows.flatMap(sessionIdsIn));
  const sessionNamesOf = (row: (typeof rows)[number]) => {
    const ids = sessionIdsIn(row);
    return ids.length > 0 ? { sessionNames: Object.fromEntries([...namesById].filter(([id]) => ids.includes(id))) } : {};
  };
  return rows.map((row) => ({
    ...row,
    ...sessionNamesOf(row),
    createdAt: row.createdAt.toISOString(),
    actorName: row.actorId === null ? null : row.actorName,
    actorTeam: teamOf(row.actorId),
  }));
}
