import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getTask, listTasks } from "@/lib/data/tasks";
import { uuidSchema } from "@/lib/schemas/common";
import { EMPTY_FILTERS } from "@/lib/task-filters";
import { getProject, getWorkspace } from "@/lib/workspace";
import { ProjectBoard } from "../../_components/board";

/** A deep link: the board with one task open. The task must belong to this project. */
export default async function TaskPage({
  params,
}: {
  params: Promise<{ agencySlug: string; projectSlug: string; id: string }>;
}) {
  const [user, { agencySlug, projectSlug, id }] = await Promise.all([getCurrentUser(), params]);
  if (!user) redirect("/login");
  if (!uuidSchema.safeParse(id).success) notFound();
  const ws = await getWorkspace(user.id, agencySlug);
  if (!ws) notFound();
  const ctx = await getProject(ws, projectSlug);
  if (!ctx) notFound();

  const [task, tasks] = await Promise.all([
    getTask(ctx.project.id, id),
    listTasks({ projectId: ctx.project.id }, EMPTY_FILTERS),
  ]);
  if (!task) notFound();

  return <ProjectBoard initialTasks={tasks} initialTaskId={id} />;
}
