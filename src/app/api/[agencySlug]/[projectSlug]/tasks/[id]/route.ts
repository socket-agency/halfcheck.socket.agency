import { NextResponse } from "next/server";
import { requireTaskAccess } from "@/lib/api-auth";
import { isDataError } from "@/lib/data/errors";
import { getSession } from "@/lib/data/sessions";
import { definedEntries } from "@/lib/data/shared";
import { deleteTask, updateTask } from "@/lib/data/tasks";
import { dataErrorResponse, jsonError, parseJson } from "@/lib/http";
import { canDeleteTask, canEditTask, filterClientUpdates } from "@/lib/permissions";
import { taskAsSeenBy } from "@/lib/reviews";
import { updateTaskSchema } from "@/lib/schemas/task";
import { sessionEntry, type TaskSession } from "@/lib/session-view";

type Context = { params: Promise<{ agencySlug: string; projectSlug: string; id: string }> };

export async function GET(request: Request, { params }: Context) {
  const { agencySlug, projectSlug, id } = await params;
  const access = await requireTaskAccess(request, agencySlug, projectSlug, id);
  if (access.error) return access.error;
  const task = taskAsSeenBy(access.role, access.task);
  const stored = task.sessionId ? await getSession(access.project.id, task.sessionId) : null;
  const session: TaskSession | null = stored && { ...sessionEntry(stored), readSeq: stored.readSeq, since: task.sessionSince };
  return NextResponse.json({ task, session });
}

/** Staff, managers and contributors edit anything; clients edit safe fields of their own backlog tasks. */
export async function PATCH(request: Request, { params }: Context) {
  const { agencySlug, projectSlug, id } = await params;
  const access = await requireTaskAccess(request, agencySlug, projectSlug, id);
  if (access.error) return access.error;
  if (!canEditTask(access.role, access.session.userId, access.task)) return jsonError(403, "Forbidden");

  const body = await parseJson(request);
  if (body.error) return body.error;
  const parsed = updateTaskSchema.safeParse(body.data);
  if (!parsed.success) return jsonError(400, "Invalid task data", parsed.error.flatten());

  const updates = definedEntries(parsed.data);
  if (access.role === "client" && filterClientUpdates(updates) === null) {
    return jsonError(403, "Clients can only edit title, description, repository, feature, priority, people, team and due date on their own backlog tasks");
  }

  try {
    const task = await updateTask(access.project.id, id, updates, access.session.userId, {
      guard: (row) => canEditTask(access.role, access.session.userId, row),
      reviewsBy: "person",
    });
    if (!task) return jsonError(404, "Task not found");
    return NextResponse.json({ task: taskAsSeenBy(access.role, task) });
  } catch (err) {
    if (isDataError(err)) return dataErrorResponse(err);
    throw err;
  }
}

/** Owners, managers and agency members only. The task is kept for the activity log. */
export async function DELETE(request: Request, { params }: Context) {
  const { agencySlug, projectSlug, id } = await params;
  const access = await requireTaskAccess(request, agencySlug, projectSlug, id);
  if (access.error) return access.error;
  if (!canDeleteTask(access.role)) return jsonError(403, "Forbidden");

  const task = await deleteTask(access.project.id, id, access.session.userId);
  if (!task) return jsonError(404, "Task not found");
  return NextResponse.json({ success: true });
}
