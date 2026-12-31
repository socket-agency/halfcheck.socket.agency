import Link from "next/link";
import type { ProjectSummary } from "@/lib/data/summary";
import { OwnProjectMark } from "@/components/own-project-mark";
import { ownProjectFirst } from "@/lib/own-project";
import { projectColor } from "@/lib/project-color";
import { Meter } from "./meter";

export function ProjectBreakdown({
  agencySlug,
  projects,
  ownProjectSlug,
}: {
  agencySlug: string;
  projects: ProjectSummary[];
  ownProjectSlug: string | null;
}) {
  return (
    <section className="rounded-xl border border-border bg-card">
      <h2 className="px-5 pt-5 text-sm font-medium">Projects</h2>
      <ul className="mt-2 divide-y divide-border">
        {ownProjectFirst(projects, ownProjectSlug).map((project) => {
          const color = projectColor(project.slug);
          const own = project.slug === ownProjectSlug;
          return (
            <li key={project.id}>
              <Link
                href={`/${agencySlug}/${project.slug}`}
                className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 px-5 py-3 outline-none transition-colors hover:bg-accent focus-visible:bg-accent sm:grid-cols-[minmax(0,1fr)_10rem_auto]"
              >
                <span className="flex min-w-0 items-center gap-2">
                  {own ? (
                    <OwnProjectMark className="size-3" />
                  ) : (
                    <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />
                  )}
                  <span className="truncate text-sm font-medium">{project.name}</span>
                  {own ? <span className="shrink-0 text-xs text-muted-foreground">This app</span> : null}
                </span>
                <span className="order-last col-span-2 sm:order-none sm:col-span-1">
                  <Meter
                    value={project.done}
                    max={project.total}
                    color={color}
                    label={`${project.name}: ${project.done} of ${project.total} done`}
                  />
                </span>
                <span className="text-right text-xs tabular-nums text-muted-foreground">
                  {project.done}/{project.total} done
                  {project.overdue > 0 ? <span className="ml-2 text-primary">{project.overdue} overdue</span> : null}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
