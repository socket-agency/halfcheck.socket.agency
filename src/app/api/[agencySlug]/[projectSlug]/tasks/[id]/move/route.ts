import { NextResponse } from "next/server";
import { requireTaskAccess } from "@/lib/api-auth";
import { isDataError } from "@/lib/data/errors";
import { moveTask } from "@/lib/data/tasks";
import { dataErrorResponse, jsonError, parseJson } from "@/lib/http";
import { canReorder } from "@/lib/permissions";
import { withVisibleReviews } from "@/lib/reviews";
import { moveTaskSchema } from "@/lib/schemas/task";

type Context = { params: Promise<{ agencySlug: string; projectSlug: string; id: string }> };

/**
 * Drag-and-drop lands here with identities, not indices: the target column
 * and the task to follow. The server places the task against the full column
 * in one transaction and returns that column so the board can reconcile.
 */
export async function PATCH(request: Request, { params }: Context) {
  const { agencySlug, projectSlug, id } = await params;
  const access = await requireTaskAccess(request, agencySlug, projectSlug, id);
  if (access.error) return access.error;
  if (!canReorder(access.role)) return jsonError(403, "Forbidden");

  const body = await parseJson(request);
  if (body.error) return body.error;
  const parsed = moveTaskSchema.safeParse(body.data);
  if (!parsed.success) return jsonError(400, "Invalid move", parsed.error.flatten());

  try {
    const result = await moveTask(access.project.id, id, parsed.data, access.session.userId, { reviewsBy: "person" });
    if (!result) return jsonError(404, "Task not found");
    return NextResponse.json({
      task: withVisibleReviews(access.role, result.task),
      column: result.column.map((task) => withVisibleReviews(access.role, task)),
    });
  } catch (err) {
    if (isDataError(err)) return dataErrorResponse(err);
    throw err;
  }
}
