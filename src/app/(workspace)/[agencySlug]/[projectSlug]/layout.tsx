import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { withFeatureColors } from "@/lib/feature-view";
import { withColors } from "@/lib/repository-view";
import { sessionEntries } from "@/lib/session-view";
import { getProject, getWorkspace } from "@/lib/workspace";
import { ProjectProvider, type ProjectValue } from "./_components/project-provider";

export default async function ProjectLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ agencySlug: string; projectSlug: string }>;
}) {
  const [user, { agencySlug, projectSlug }] = await Promise.all([getCurrentUser(), params]);
  if (!user) redirect("/login");
  const ws = await getWorkspace(user.id, agencySlug);
  if (!ws) notFound();
  const ctx = await getProject(ws, projectSlug);
  if (!ctx) notFound();

  const value: ProjectValue = {
    scope: { agencySlug, projectSlug },
    project: {
      id: ctx.project.id,
      name: ctx.project.name,
      slug: ctx.project.slug,
      status: ctx.project.status,
      description: ctx.project.description,
    },
    role: ctx.role,
    people: ctx.people,
    repositories: withColors(ctx.project.repositories),
    features: withFeatureColors(ctx.project.features),
    sessions: sessionEntries(ctx.project.sessions),
  };

  return <ProjectProvider value={value}>{children}</ProjectProvider>;
}
