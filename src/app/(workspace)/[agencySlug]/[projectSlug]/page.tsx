import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { listTasks } from "@/lib/data/tasks";
import { EMPTY_FILTERS } from "@/lib/task-filters";
import { getProject, getWorkspace } from "@/lib/workspace";
import { ProjectBoard } from "./_components/board";

export default async function ProjectPage({
  params,
}: {
  params: Promise<{ agencySlug: string; projectSlug: string }>;
}) {
  const [user, { agencySlug, projectSlug }] = await Promise.all([getCurrentUser(), params]);
  if (!user) redirect("/login");
  const ws = await getWorkspace(user.id, agencySlug);
  if (!ws) notFound();
  const ctx = await getProject(ws, projectSlug);
  if (!ctx) notFound();

  const tasks = await listTasks({ projectId: ctx.project.id }, EMPTY_FILTERS);
  return <ProjectBoard initialTasks={tasks} />;
}
