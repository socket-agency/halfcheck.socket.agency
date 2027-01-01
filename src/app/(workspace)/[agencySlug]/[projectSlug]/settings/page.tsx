import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { countTasksByRepository, listRepositories } from "@/lib/data/repositories";
import { redirectFromFormerSlug } from "@/lib/former-slug-redirect";
import { canDeleteProject, canEditProject, canManageRepositories } from "@/lib/permissions";
import { getProject, getWorkspace } from "@/lib/workspace";
import { AccessDenied } from "../../_components/access-denied";
import { ProjectSettingsForm } from "./_components/project-settings-form";
import { RepositoriesPanel } from "./_components/repositories-panel";

export default async function ProjectSettingsPage({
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
  redirectFromFormerSlug({ agencySlug, projectSlug }, ctx.project.slug, ["settings"]);
  if (!canEditProject(ctx.role)) {
    return <AccessDenied agencySlug={ws.agency.slug} what="this project's settings" who="the project manager or an agency owner" />;
  }

  const [repositories, taskCounts] = await Promise.all([
    listRepositories(ctx.project.id),
    countTasksByRepository(ctx.project.id),
  ]);

  return (
    <div className="mx-auto w-full max-w-xl space-y-8 p-4 sm:p-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Project settings</h1>
        <p className="text-sm text-muted-foreground">
          Lives at <span className="font-mono">/{ws.agency.slug}/{ctx.project.slug}</span>.
        </p>
      </div>
      <ProjectSettingsForm
        agencySlug={ws.agency.slug}
        project={{
          slug: ctx.project.slug,
          name: ctx.project.name,
          description: ctx.project.description,
          status: ctx.project.status,
        }}
        canDelete={canDeleteProject(ctx.role)}
      >
        {canManageRepositories(ctx.role) ? (
          <RepositoriesPanel
            scope={{ agencySlug: ws.agency.slug, projectSlug: ctx.project.slug }}
            repositories={repositories.map(({ id, name, remote }) => ({ id, name, remote, taskCount: taskCounts.get(id) ?? 0 }))}
          />
        ) : null}
      </ProjectSettingsForm>
    </div>
  );
}
