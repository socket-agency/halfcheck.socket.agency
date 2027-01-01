import { NextResponse } from "next/server";
import { requireProjectAccess } from "@/lib/api-auth";
import { isDataError } from "@/lib/data/errors";
import { createTask, listTasks } from "@/lib/data/tasks";
import { dataErrorResponse, jsonError, parseJson } from "@/lib/http";
import { allowedCreateStatus } from "@/lib/permissions";
import { seesTaskCreator, visibleReviewFilter, withVisibleReviews } from "@/lib/reviews";
import { placedCreateTaskSchema } from "@/lib/schemas/task";
import { parseTaskFilters } from "@/lib/task-filters";

type Context = { params: Promise<{ agencySlug: string; projectSlug: string }> };

/** Live tasks of the project; filters and sorting come from the query string. */
export async function GET(request: Request, { params }: Context) {
  const { agencySlug, projectSlug } = await params;
  const access = await requireProjectAccess(request, agencySlug, projectSlug);
  if (access.error) return access.error;

  const filters = parseTaskFilters(new URL(request.url).searchParams);
  const { reviewOwed, matchesNothing } = visibleReviewFilter(access.role, filters.reviewOwed);
  if (matchesNothing) return NextResponse.json({ tasks: [] });
  const tasks = await listTasks(
    { projectId: access.project.id },
    { ...filters, reviewOwed },
    { personFirst: seesTaskCreator(access.role) },
  );
  return NextResponse.json({ tasks: tasks.map((task) => withVisibleReviews(access.role, task)) });
}

/** Anyone on the project can add a task; clients always land in the backlog. */
export async function POST(request: Request, { params }: Context) {
  const { agencySlug, projectSlug } = await params;
  const access = await requireProjectAccess(request, agencySlug, projectSlug);
  if (access.error) return access.error;

  const body = await parseJson(request);
  if (body.error) return body.error;
  const parsed = placedCreateTaskSchema.safeParse(body.data);
  if (!parsed.success) return jsonError(400, "Invalid task data", parsed.error.flatten());

  try {
    const task = await createTask(
      access.project.id,
      { ...parsed.data, status: allowedCreateStatus(access.role, parsed.data.status) },
      access.session.userId,
      "person",
    );
    return NextResponse.json({ task: withVisibleReviews(access.role, task) }, { status: 201 });
  } catch (err) {
    if (isDataError(err)) return dataErrorResponse(err);
    throw err;
  }
}
