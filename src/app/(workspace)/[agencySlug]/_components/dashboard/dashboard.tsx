"use client";

import { useFollowedValue } from "@/hooks/use-followed-value";
import { dashboardApi } from "@/lib/api-paths";
import { canCreateProject } from "@/lib/permissions";
import type { BoardSummary } from "@/lib/data/summary";
import { countByLevel, stalenessConfig, stalenessHealth, stalenessLevels } from "@/lib/staleness";
import { priorityColors, priorityLabels, statusColors, statusLabels, teamColors, teamLabels } from "@/lib/task-config";
import { taskPriorities, taskStatuses, taskTeams } from "@/lib/types";
import { CreateProjectDialog } from "../create-project-dialog";
import { useWorkspace } from "../workspace-provider";
import { Distribution } from "./distribution";
import { Meter } from "./meter";
import { ProjectBreakdown } from "./project-breakdown";
import { Stat } from "./stat";
import { RecentlyCompleted, StaleTasks } from "./task-lists";

export function Dashboard({ agencySlug, rendered }: { agencySlug: string; rendered: BoardSummary }) {
  const { value: summary } = useFollowedValue(dashboardApi(agencySlug), rendered, "everything");
  const { agency, role, projects, ownProjectSlug } = useWorkspace();
  const slugById = new Map(projects.map((project) => [project.id, project.slug]));
  const hrefFor = (task: { id: string; projectId: string }) => {
    const slug = slugById.get(task.projectId);
    return slug ? `/${agency.slug}/${slug}/tasks/${task.id}` : null;
  };
  const inProgress = (summary.byStatus.in_progress ?? 0) + (summary.byStatus.in_review ?? 0);
  const health = stalenessHealth(summary.stalenessScore);
  const staleCounts = countByLevel(summary.staleTasks);
  const projectCount = projects.length;

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold">{agency.name}</h1>
          <p className="text-sm text-muted-foreground">
            {projectCount === 0
              ? "No projects yet."
              : `${projectCount} ${projectCount === 1 ? "project" : "projects"}, ${summary.total} ${summary.total === 1 ? "task" : "tasks"}`}
          </p>
        </div>
        {canCreateProject(role) ? <CreateProjectDialog /> : null}
      </div>

      {projectCount === 0 ? (
        <div className="rounded-xl border border-dashed border-border px-6 py-12 text-center">
          <p className="text-base font-medium">Start with a project</p>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
            {canCreateProject(role)
              ? "Each project is a board for one client or piece of work."
              : "An owner of the agency has not created a project yet."}
          </p>
        </div>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Open tasks" value={summary.total - summary.done} />
            <Stat label="Completed" value={summary.done} detail={`${summary.completionRate}%`} />
            <Stat label="In progress" value={inProgress} />
            <Stat label="Overdue" value={summary.overdue} tone={summary.overdue > 0 ? stalenessConfig.abandoned.color : undefined} />
          </div>

          <section className="grid gap-4 rounded-xl border border-border bg-card p-5 sm:grid-cols-[auto_1fr] sm:items-center sm:gap-8">
            <div>
              <h2 className="text-sm font-medium">Board health</h2>
              <p className="mt-1 flex items-baseline gap-3">
                <span className="text-5xl font-semibold tabular-nums tracking-tight" style={{ color: health.color }}>
                  {summary.stalenessScore}
                </span>
                <span className="text-sm font-medium" style={{ color: health.color }}>
                  {health.label}
                </span>
              </p>
            </div>
            <div className="space-y-3">
              <Meter
                value={summary.stalenessScore}
                max={100}
                color={health.color}
                label={`Staleness score ${summary.stalenessScore} of 100`}
              />
              <p className="text-xs text-muted-foreground">
                {summary.staleTasks.length === 0
                  ? "Every open task was touched in the last week."
                  : stalenessLevels
                      .filter((level) => staleCounts[level] > 0)
                      .map((level) => `${staleCounts[level]} ${stalenessConfig[level].label.toLowerCase()}`)
                      .join(", ")}
              </p>
            </div>
          </section>

          <ProjectBreakdown
            agencySlug={agency.slug}
            projects={summary.byProject ?? []}
            ownProjectSlug={ownProjectSlug}
          />

          <div className="grid gap-4 lg:grid-cols-3">
            <Distribution
              title="By status"
              total={summary.total}
              rows={taskStatuses.map((status) => ({
                key: status,
                label: statusLabels[status],
                color: statusColors[status],
                count: summary.byStatus[status] ?? 0,
              }))}
            />
            <Distribution
              title="By priority"
              total={summary.total}
              rows={taskPriorities.map((priority) => ({
                key: priority,
                label: priorityLabels[priority],
                color: priorityColors[priority],
                count: summary.byPriority[priority] ?? 0,
              }))}
            />
            <Distribution
              title="By team"
              total={summary.total}
              rows={taskTeams.map((team) => ({
                key: team,
                label: teamLabels[team],
                color: teamColors[team],
                count: summary.byTeam[team] ?? 0,
              }))}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <RecentlyCompleted items={summary.recentlyCompleted} hrefFor={hrefFor} />
            <StaleTasks items={summary.staleTasks} hrefFor={hrefFor} />
          </div>
        </>
      )}
    </div>
  );
}
