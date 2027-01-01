import { NextResponse } from "next/server";
import { requireAgencyAccess } from "@/lib/api-auth";
import { resolveAgencyWideRole } from "@/lib/data/access";
import { listProjectsForUser, type ProjectWithRole } from "@/lib/data/projects";
import { listTasks } from "@/lib/data/tasks";
import { jsonError } from "@/lib/http";
import { canViewDashboard, isAgencyStaff } from "@/lib/permissions";
import { withVisibleReviews } from "@/lib/reviews";
import { EMPTY_FILTERS, applyTaskFilters, compareTasks, parseTaskFilters, type TaskFilters } from "@/lib/task-filters";
import type { Task } from "@/lib/types";

type Context = { params: Promise<{ agencySlug: string }> };

async function listTasksAsSeenIn(projects: ProjectWithRole[], filters: TaskFilters): Promise<Task[]> {
  const roleByProject = new Map(projects.map((project) => [project.id, project.role]));
  const tasks = await listTasks({ projectIds: [...roleByProject.keys()] }, EMPTY_FILTERS);
  const visible = tasks.map((task) => withVisibleReviews(roleByProject.get(task.projectId), task));
  return applyTaskFilters(visible, filters).sort(compareTasks(filters.sort, filters.order));
}

/** Every live task in the agency for staff, plus the projects needed to label them. */
export async function GET(request: Request, { params }: Context) {
  const { agencySlug } = await params;
  const access = await requireAgencyAccess(request, agencySlug);
  if (access.error) return access.error;
  const { agency, agencyRole, session } = access;
  const role = agencyRole ?? (await resolveAgencyWideRole(session.userId, agency.id));
  if (!canViewDashboard(role)) return jsonError(403, "Forbidden");

  const filters = parseTaskFilters(new URL(request.url).searchParams);
  const projects = await listProjectsForUser(agency.id, session.userId);
  const tasks = isAgencyStaff(agencyRole)
    ? await listTasks({ agencyId: agency.id }, filters, { personFirst: true })
    : await listTasksAsSeenIn(projects, filters);
  return NextResponse.json({
    tasks,
    projects: projects.map(({ id, name, slug, status }) => ({ id, name, slug, status })),
  });
}
