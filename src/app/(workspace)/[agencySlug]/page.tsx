import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { canCreateProject, canViewDashboard } from "@/lib/permissions";
import { projectColor } from "@/lib/project-color";
import { getWorkspace } from "@/lib/workspace";
import { CreateProjectDialog } from "./_components/create-project-dialog";

/** The agency's front page: staff see the project overview; clients go straight to their first board. */
export default async function AgencyPage({ params }: { params: Promise<{ agencySlug: string }> }) {
  const [user, { agencySlug }] = await Promise.all([getCurrentUser(), params]);
  if (!user) redirect("/login");
  const ws = await getWorkspace(user.id, agencySlug);
  if (!ws) notFound();

  if (!canViewDashboard(ws.role)) {
    const first = ws.projects.find((project) => project.status === "active") ?? ws.projects[0];
    if (first) redirect(`/${ws.agency.slug}/${first.slug}`);
  }

  return (
    <div className="mx-auto w-full max-w-5xl space-y-8 p-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold">{ws.agency.name}</h1>
          <p className="text-sm text-muted-foreground">
            {ws.projects.length === 0 ? "No projects yet." : `${ws.projects.length} ${ws.projects.length === 1 ? "project" : "projects"}`}
          </p>
        </div>
        {canCreateProject(ws.role) ? <CreateProjectDialog /> : null}
      </div>

      {ws.projects.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border px-6 py-12 text-center">
          <p className="text-base font-medium">Start with a project</p>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
            {canCreateProject(ws.role)
              ? "Each project is a board for one client or piece of work."
              : "An owner of the agency has not created a project yet."}
          </p>
        </div>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {ws.projects.map((project) => (
            <li key={project.id}>
              <Link
                href={`/${ws.agency.slug}/${project.slug}`}
                className="flex h-full flex-col gap-2 rounded-xl border border-border bg-card p-5 outline-none transition-colors hover:border-foreground/20 hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <span className="flex items-center gap-2">
                  <span aria-hidden className="size-2.5 rounded-full" style={{ backgroundColor: projectColor(project.slug) }} />
                  <span className="truncate text-base font-medium">{project.name}</span>
                </span>
                <span className="truncate font-mono text-xs text-muted-foreground">/{project.slug}</span>
                {project.status === "archived" ? (
                  <span className="text-xs text-muted-foreground">Archived</span>
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
