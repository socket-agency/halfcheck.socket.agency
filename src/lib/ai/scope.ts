/**
 * What an assistant (AI chat or MCP) may reach on behalf of a user, derived
 * from their `ChatContext`. Shared so both surfaces enforce one rule set.
 */
import type { Task } from "@/db/schema";
import { listFeatures } from "@/lib/data/features";
import type { ProjectWithRole } from "@/lib/data/projects";
import { listRepositories } from "@/lib/data/repositories";
import { findTaskAcrossProjects, listTasks, type TaskScope } from "@/lib/data/tasks";
import { isAgencyStaff } from "@/lib/permissions";
import { REVIEW_STATUS, reviewsOwed, reviewsVisibleTo, seesTaskCreator, visibleReviewFilter, withVisibleReviews } from "@/lib/reviews";
import { findBySlug } from "@/lib/slugs";
import { parseTaskFilters } from "@/lib/task-filters";
import type { ChatContext } from "./context";

export type ToolError = { error: string };
export const NOT_FOUND: ToolError = { error: "Task not found" };

export const isToolError = (value: unknown): value is ToolError =>
  typeof value === "object" && value !== null && "error" in value;

/** The project a call is about: the named one, the chat's project, or the only one visible. */
export function projectFor(ctx: ChatContext, projectSlug?: string): ProjectWithRole | ToolError {
  if (projectSlug) {
    return findBySlug(ctx.projects, projectSlug) ?? { error: `Project "${projectSlug}" not found` };
  }
  if (ctx.project) return ctx.project;
  if (ctx.projects.length === 1) return ctx.projects[0];
  return { error: `Say which project: ${ctx.projects.map((p) => p.slug).join(", ")}` };
}

/** Where to read tasks from: one project, the whole agency for staff, or each visible project. */
export function scopesFor(ctx: ChatContext, projectSlug?: string): TaskScope[] | ToolError {
  if (projectSlug || ctx.project) {
    const project = projectFor(ctx, projectSlug);
    return isToolError(project) ? project : [{ projectId: project.id }];
  }
  if (isAgencyStaff(ctx.agencyRole)) return [{ agencyId: ctx.agency.id }];
  return ctx.projects.map((p) => ({ projectId: p.id }));
}

export const roleOn = (ctx: ChatContext, projectId: string) =>
  ctx.projects.find((p) => p.id === projectId)?.role ?? null;

export const visibleTask = (ctx: ChatContext, task: Task): Task => withVisibleReviews(roleOn(ctx, task.projectId), task);

export function summarizeTask(ctx: ChatContext, task: Task) {
  const visible = reviewsVisibleTo(roleOn(ctx, task.projectId));
  return {
    id: task.id,
    project: ctx.projects.find((p) => p.id === task.projectId)?.slug ?? task.projectId,
    title: task.title,
    status: task.status,
    priority: task.priority,
    team: task.team,
    assignedTo: task.assignedTo,
    reviewerId: task.reviewerId,
    repositoryId: task.repositoryId,
    featureId: task.featureId,
    dueDate: task.dueDate,
    createdVia: seesTaskCreator(roleOn(ctx, task.projectId)) ? task.createdVia : null,
    ...(task.status === REVIEW_STATUS ? { reviewsOwed: reviewsOwed(task).filter((kind) => visible.includes(kind)) } : {}),
    ...(task.status === "to_deploy" ? { deployNote: task.deployNote } : {}),
  };
}

export async function collectTasks(
  ctx: ChatContext,
  projectSlug: string | undefined,
  filters: Record<string, string | undefined>,
): Promise<Task[] | ToolError> {
  const scopes = scopesFor(ctx, projectSlug);
  if (isToolError(scopes)) return scopes;
  const parsed = parseTaskFilters(filters);
  const lists = await Promise.all(
    scopes.map((scope) => {
      if (!("projectId" in scope)) return listTasks(scope, parsed, { personFirst: true });
      const role = roleOn(ctx, scope.projectId);
      const { reviewOwed, matchesNothing } = visibleReviewFilter(role, parsed.reviewOwed);
      return matchesNothing ? [] : listTasks(scope, { ...parsed, reviewOwed }, { personFirst: seesTaskCreator(role) });
    }),
  );
  return lists.flat();
}

async function collectFromProjects<T extends object>(
  ctx: ChatContext,
  projectSlug: string | undefined,
  read: (projectId: string) => Promise<T[]>,
): Promise<(T & { project: string })[] | ToolError> {
  const named = projectSlug || ctx.project ? projectFor(ctx, projectSlug) : null;
  if (isToolError(named)) return named;
  const lists = await Promise.all(
    (named ? [named] : ctx.projects).map(async (project) =>
      (await read(project.id)).map((item) => ({ ...item, project: project.slug })),
    ),
  );
  return lists.flat();
}

export const collectRepositories = (ctx: ChatContext, projectSlug: string | undefined) =>
  collectFromProjects(ctx, projectSlug, async (projectId) =>
    (await listRepositories(projectId)).map(({ id, name, remote }) => ({ id, name, remote })),
  );

export const collectFeatures = (ctx: ChatContext, projectSlug: string | undefined) =>
  collectFromProjects(ctx, projectSlug, async (projectId) =>
    (await listFeatures(projectId)).map(({ id, name, finishedAt }) => ({ id, name, finished: finishedAt !== null })),
  );

/** A live task the caller can see, wherever it lives among their projects. */
export async function reachableTask(ctx: ChatContext, taskId: string): Promise<Task | null> {
  const projectIds = ctx.project ? [ctx.project.id] : ctx.projects.map((p) => p.id);
  return findTaskAcrossProjects(projectIds, taskId);
}

export const today = () => new Date().toISOString().slice(0, 10);
