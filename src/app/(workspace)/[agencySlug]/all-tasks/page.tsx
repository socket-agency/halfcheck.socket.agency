import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { listAgencyPeople } from "@/lib/data/members";
import { listTasks } from "@/lib/data/tasks";
import { canViewDashboard, isAgencyStaff } from "@/lib/permissions";
import { withVisibleReviews } from "@/lib/reviews";
import { EMPTY_FILTERS } from "@/lib/task-filters";
import { getWorkspace } from "@/lib/workspace";
import { AccessDenied } from "../_components/access-denied";
import { AllTasksTable } from "./_components/all-tasks-table";

/** Every live task across the agency's projects, for staff. Filters and sorting live in the URL. */
export default async function AllTasksPage({ params }: { params: Promise<{ agencySlug: string }> }) {
  const [user, { agencySlug }] = await Promise.all([getCurrentUser(), params]);
  if (!user) redirect("/login");
  const ws = await getWorkspace(user.id, agencySlug);
  if (!ws) notFound();
  if (!canViewDashboard(ws.role)) return <AccessDenied agencySlug={ws.agency.slug} what="the agency task list" />;

  // Agency staff reach every project; a project-only manager only the projects they belong to.
  const staff = isAgencyStaff(ws.role);
  const projectIds = ws.projects.map((project) => project.id);
  const [tasks, people] = await Promise.all([
    listTasks(staff ? { agencyId: ws.agency.id } : { projectIds }, EMPTY_FILTERS),
    listAgencyPeople(ws.agency.id, staff ? undefined : projectIds),
  ]);

  const roleByProject = new Map(ws.projects.map((project) => [project.id, project.role]));

  return (
    <AllTasksTable
      agencySlug={ws.agency.slug}
      initialTasks={tasks.map((task) => withVisibleReviews(roleByProject.get(task.projectId) ?? ws.role, task))}
      people={people}
      projects={ws.projects.map(({ id, name, slug, repositories }) => ({
        id,
        name,
        slug,
        repositories: repositories.map((repository) => ({ id: repository.id, name: repository.name })),
      }))}
    />
  );
}
