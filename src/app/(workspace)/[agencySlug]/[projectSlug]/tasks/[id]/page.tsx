import { notFound, redirect } from "next/navigation";
import type { PageSearchParams } from "@/lib/api-paths";
import { getCurrentUser } from "@/lib/auth";
import { redirectFromFormerSlug } from "@/lib/former-slug-redirect";
import { getTask, listTasks } from "@/lib/data/tasks";
import { withVisibleReviews } from "@/lib/reviews";
import { uuidSchema } from "@/lib/schemas/common";
import { EMPTY_FILTERS } from "@/lib/task-filters";
import { getProject, getWorkspace } from "@/lib/workspace";
import { ProjectBoard } from "../../_components/board";

/** A deep link: the board with one task open. The task must belong to this project. */
export default async function TaskPage({
  params,
  searchParams,
}: {
  params: Promise<{ agencySlug: string; projectSlug: string; id: string }>;
  searchParams: Promise<PageSearchParams>;
}) {
  const [user, { agencySlug, projectSlug, id }, query] = await Promise.all([getCurrentUser(), params, searchParams]);
  if (!user) redirect("/login");
  if (!uuidSchema.safeParse(id).success) notFound();
  const ws = await getWorkspace(user.id, agencySlug);
  if (!ws) notFound();
  const ctx = await getProject(ws, projectSlug);
  if (!ctx) notFound();
  redirectFromFormerSlug({ agencySlug, projectSlug }, ctx.project.slug, ["tasks", id], query);

  const [task, tasks] = await Promise.all([
    getTask(ctx.project.id, id),
    listTasks({ projectId: ctx.project.id }, EMPTY_FILTERS),
  ]);
  if (!task) notFound();

  return <ProjectBoard initialTasks={tasks.map((row) => withVisibleReviews(ctx.role, row))} />;
}
