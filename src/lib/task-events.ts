import { db, type Executor } from "@/db";
import { taskEvents, type Task, type TaskEventType } from "@/db/schema";

export interface LogEventParams {
  taskId: string;
  actorId: string | null;
  type: TaskEventType;
  oldValue?: unknown;
  newValue?: unknown;
  metadata?: Record<string, unknown>;
}

/** Appends one activity-log row; runs inside the caller's transaction when given one. */
export async function logTaskEvent(params: LogEventParams, executor: Executor = db): Promise<void> {
  await executor.insert(taskEvents).values({
    taskId: params.taskId,
    actorId: params.actorId,
    type: params.type,
    oldValue: params.oldValue ?? null,
    newValue: params.newValue ?? null,
    metadata: params.metadata ?? null,
  });
}

const FIELD_EVENT_MAP = {
  status: "status_changed",
  priority: "priority_changed",
  assignedTo: "assignee_changed",
  reviewerId: "reviewer_changed",
  dueDate: "due_date_changed",
  title: "title_changed",
  description: "description_changed",
  deployNote: "deploy_note_changed",
  repositoryId: "repository_changed",
  featureId: "feature_changed",
  sessionId: "session_changed",
} as const satisfies Partial<Record<keyof Task, TaskEventType>>;

type TrackedField = keyof typeof FIELD_EVENT_MAP;

/** Logs one event per tracked field that actually changed. Description bodies are not stored. */
export async function logTaskChanges(
  oldTask: Task,
  updates: Partial<Pick<Task, TrackedField>>,
  actorId: string | null,
  executor: Executor = db,
): Promise<void> {
  const events: LogEventParams[] = [];
  for (const field of Object.keys(FIELD_EVENT_MAP) as TrackedField[]) {
    const next = updates[field];
    if (next === undefined || next === oldTask[field]) continue;
    const hidden = field === "description";
    events.push({
      taskId: oldTask.id,
      actorId,
      type: FIELD_EVENT_MAP[field],
      oldValue: hidden ? null : oldTask[field],
      newValue: hidden ? null : next,
    });
  }
  for (const event of events) await logTaskEvent(event, executor);
}
