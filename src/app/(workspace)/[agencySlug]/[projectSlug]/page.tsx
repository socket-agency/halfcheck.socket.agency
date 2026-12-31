import { notFound, redirect } from "next/navigation";
import type { PageSearchParams } from "@/lib/api-paths";
import { getCurrentUser } from "@/lib/auth";
import { redirectFromFormerSlug } from "@/lib/former-slug-redirect";
import { listTasks } from "@/lib/data/tasks";
import { withVisibleReviews } from "@/lib/reviews";
import { EMPTY_FILTERS } from "@/lib/task-filters";
import { getProject, getWorkspace } from "@/lib/workspace";
import { ProjectBoard } from "./_components/board";

export default async function ProjectPage({
  params,
  searchParams,
}: {
  params: Promise<{ agencySlug: string; projectSlug: string }>;
  searchParams: Promise<PageSearchParams>;
}) {
  const [user, { agencySlug, projectSlug }, query] = await Promise.all([getCurrentUser(), params, searchParams]);
  if (!user) redirect("/login");
  const ws = await getWorkspace(user.id, agencySlug);
  if (!ws) notFound();
  const ctx = await getProject(ws, projectSlug);
  if (!ctx) notFound();
  redirectFromFormerSlug({ agencySlug, projectSlug }, ctx.project.slug, [], query);

  const tasks = await listTasks({ projectId: ctx.project.id }, EMPTY_FILTERS);
  return <ProjectBoard initialTasks={tasks.map((task) => withVisibleReviews(ctx.role, task))} />;
}
