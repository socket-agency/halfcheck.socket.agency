import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { locateTask } from "@/lib/data/tasks";
import { uuidSchema } from "@/lib/schemas/common";

/** Legacy deep links (`/tasks/<id>`) still resolve: send the viewer to the task inside its project board. */
export default async function LegacyTaskPage({ params }: { params: Promise<{ id: string }> }) {
  const [user, { id }] = await Promise.all([getCurrentUser(), params]);
  if (!user) redirect(`/login?next=${encodeURIComponent(`/tasks/${id}`)}`);
  if (!uuidSchema.safeParse(id).success) notFound();

  const location = await locateTask(user.id, id);
  if (!location) notFound();
  redirect(`/${location.agencySlug}/${location.projectSlug}/tasks/${id}`);
}
