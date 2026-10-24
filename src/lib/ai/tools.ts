import { tool } from "ai";
import { z } from "zod";
import { taskPriorities, taskStatuses, taskTeams, type Task } from "@/db/schema";
import { isDataError } from "@/lib/data/errors";
import { listProjectPeople } from "@/lib/data/members";
import type { ProjectWithRole } from "@/lib/data/projects";
import { definedEntries } from "@/lib/data/shared";
import { getBoardSummary } from "@/lib/data/summary";
import {
  createTask as createTaskRow,
  deleteTask as deleteTaskRow,
  findTaskAcrossProjects,
  listTasks as listTaskRows,
  updateTask as updateTaskRow,
  type TaskScope,
} from "@/lib/data/tasks";
import {
  allowedCreateStatus,
  canChangeStatus,
  canDeleteTask,
  canEditTask,
  filterClientUpdates,
  isAgencyStaff,
} from "@/lib/permissions";
import { createTaskSchema, updateTaskSchema } from "@/lib/schemas/task";
import { parseTaskFilters } from "@/lib/task-filters";
import type { ChatContext } from "./context";

type ToolError = { error: string };
const NOT_FOUND: ToolError = { error: "Task not found" };

const projectSlugField = z.string().optional().describe("Project slug; defaults to the current project");

/** The project a tool call is about: the named one, the chat's project, or the only one visible. */
function projectFor(ctx: ChatContext, projectSlug?: string): ProjectWithRole | ToolError {
  if (projectSlug) {
    return ctx.projects.find((p) => p.slug === projectSlug) ?? { error: `Project "${projectSlug}" not found` };
  }
  if (ctx.project) return ctx.project;
  if (ctx.projects.length === 1) return ctx.projects[0];
  return { error: `Say which project: ${ctx.projects.map((p) => p.slug).join(", ")}` };
}

/** Where to read tasks from: one project, the whole agency for staff, or each visible project. */
function scopesFor(ctx: ChatContext, projectSlug?: string): TaskScope[] | ToolError {
  if (projectSlug || ctx.project) {
    const project = projectFor(ctx, projectSlug);
    return "error" in project ? project : [{ projectId: project.id }];
  }
  if (isAgencyStaff(ctx.agencyRole)) return [{ agencyId: ctx.agency.id }];
  return ctx.projects.map((p) => ({ projectId: p.id }));
}

const isError = (value: unknown): value is ToolError =>
  typeof value === "object" && value !== null && "error" in value;

const roleOn = (ctx: ChatContext, projectId: string) => ctx.projects.find((p) => p.id === projectId)?.role ?? null;

function summarizeTask(ctx: ChatContext, task: Task) {
  return {
    id: task.id,
    project: ctx.projects.find((p) => p.id === task.projectId)?.slug ?? task.projectId,
    title: task.title,
    status: task.status,
    priority: task.priority,
    team: task.team,
    assignedTo: task.assignedTo,
    reviewerId: task.reviewerId,
    dueDate: task.dueDate,
  };
}

async function collectTasks(ctx: ChatContext, projectSlug: string | undefined, filters: Record<string, string | undefined>) {
  const scopes = scopesFor(ctx, projectSlug);
  if (isError(scopes)) return scopes;
  const parsed = parseTaskFilters(filters);
  const lists = await Promise.all(scopes.map((scope) => listTaskRows(scope, parsed)));
  return lists.flat();
}

async function reachableTask(ctx: ChatContext, taskId: string): Promise<Task | null> {
  const projectIds = ctx.project ? [ctx.project.id] : ctx.projects.map((p) => p.id);
  return findTaskAcrossProjects(projectIds, taskId);
}

const today = () => new Date().toISOString().slice(0, 10);

function readTools(ctx: ChatContext) {
  return {
    listTasks: tool({
      description: "List tasks, optionally filtered. Returns ids you can pass to other tools.",
      inputSchema: z.object({
        projectSlug: projectSlugField,
        status: z.enum(taskStatuses).optional(),
        priority: z.enum(taskPriorities).optional(),
        team: z.enum(taskTeams).optional().describe("Which side owns the task"),
        assignedTo: z.string().optional().describe("A user id from listMembers, or 'none' for unassigned"),
        overdue: z.boolean().optional().describe("Only tasks past their due date and not done"),
        search: z.string().max(200).optional().describe("Match against title and description"),
      }),
      execute: async ({ projectSlug, overdue, ...filters }) => {
        const found = await collectTasks(ctx, projectSlug, { ...filters, overdue: overdue ? "1" : undefined });
        return isError(found) ? found : found.map((t) => summarizeTask(ctx, t));
      },
    }),

    getTask: tool({
      description: "Get full details of one task by id",
      inputSchema: z.object({ taskId: z.string().uuid() }),
      execute: async ({ taskId }) => (await reachableTask(ctx, taskId)) ?? NOT_FOUND,
    }),

    getBoardSummary: tool({
      description: "Counts per status, priority and team, overdue and stale tasks, completion rate",
      inputSchema: z.object({ projectSlug: projectSlugField }),
      execute: async ({ projectSlug }) => {
        if (!projectSlug && !ctx.project && isAgencyStaff(ctx.agencyRole)) return getBoardSummary({ agencyId: ctx.agency.id });
        const project = projectFor(ctx, projectSlug);
        return isError(project) ? project : getBoardSummary({ projectId: project.id });
      },
    }),

    listProjects: tool({
      description: "Projects of this agency the user can see, with their role on each",
      inputSchema: z.object({}),
      execute: async () => ctx.projects.map((p) => ({ id: p.id, name: p.name, slug: p.slug, status: p.status, yourRole: p.role })),
    }),

    listMembers: tool({
      description: "People on a project (agency team and client team) with the ids used for assignment",
      inputSchema: z.object({ projectSlug: projectSlugField }),
      execute: async ({ projectSlug }) => {
        const project = projectFor(ctx, projectSlug);
        if (isError(project)) return project;
        const people = await listProjectPeople(project.id);
        const brief = (list: typeof people.agencyTeam) => list.map((p) => ({ id: p.id, name: p.name, role: p.role }));
        return { agencyTeam: brief(people.agencyTeam), clients: brief(people.clients) };
      },
    }),
  };
}

function createTool(ctx: ChatContext) {
  const backlogOnly = ctx.role === "client";
  return {
    createTask: tool({
      description: backlogOnly ? "Create a new task. It will go to the Backlog column." : "Create a new task",
      inputSchema: createTaskSchema.extend({ projectSlug: projectSlugField }),
      execute: async ({ projectSlug, ...input }) => {
        const project = projectFor(ctx, projectSlug);
        if (isError(project)) return project;
        try {
          const task = await createTaskRow(project.id, { ...input, status: allowedCreateStatus(project.role, input.status) }, ctx.userId);
          return { created: { id: task.id, title: task.title, status: task.status, project: project.slug } };
        } catch (err) {
          if (isDataError(err)) return { error: err.message };
          throw err;
        }
      },
    }),
  };
}

function writeTools(ctx: ChatContext) {
  return {
    updateTask: tool({
      description: "Update fields of an existing task",
      inputSchema: updateTaskSchema.extend({ taskId: z.string().uuid() }),
      execute: async ({ taskId, ...fields }) => {
        const task = await reachableTask(ctx, taskId);
        if (!task) return NOT_FOUND;
        const role = roleOn(ctx, task.projectId);
        if (!canEditTask(role, ctx.userId, task)) return { error: "You do not have permission to edit this task" };
        const updates = definedEntries(fields);
        if (role === "client" && filterClientUpdates(updates) === null) return { error: "Clients cannot change the status of a task" };
        try {
          const updated = await updateTaskRow(task.projectId, taskId, updates, ctx.userId, {
            guard: (row) => canEditTask(role, ctx.userId, row),
          });
          return updated ? { updated: { id: updated.id, title: updated.title } } : NOT_FOUND;
        } catch (err) {
          if (isDataError(err)) return { error: err.message };
          throw err;
        }
      },
    }),

    generateReport: tool({
      description: "A progress report: done, in progress, overdue and upcoming tasks",
      inputSchema: z.object({ projectSlug: projectSlugField, format: z.enum(["brief", "detailed"]).default("brief") }),
      execute: async ({ projectSlug, format }) => {
        const all = await collectTasks(ctx, projectSlug, {});
        if (isError(all)) return all;
        const day = today();
        const done = all.filter((t) => t.status === "done");
        const inProgress = all.filter((t) => t.status === "in_progress" || t.status === "in_review");
        const overdue = all.filter((t) => t.dueDate !== null && t.dueDate < day && t.status !== "done");
        const upcoming = all.filter((t) => t.dueDate !== null && t.dueDate >= day && t.status !== "done");
        const completionRate = all.length ? `${Math.round((done.length / all.length) * 100)}%` : "0%";
        if (format === "brief") {
          return { total: all.length, completed: done.length, inProgress: inProgress.length, overdue: overdue.length, completionRate };
        }
        const brief = (list: Task[]) => list.map((t) => summarizeTask(ctx, t));
        return { total: all.length, completionRate, completed: brief(done), inProgress: brief(inProgress), overdue: brief(overdue), upcoming: brief(upcoming) };
      },
    }),
  };
}

function deleteTool(ctx: ChatContext) {
  return {
    deleteTask: tool({
      description: "Delete a task by id (it stays in the activity log)",
      inputSchema: z.object({ taskId: z.string().uuid() }),
      execute: async ({ taskId }) => {
        const task = await reachableTask(ctx, taskId);
        if (!task) return NOT_FOUND;
        if (!canDeleteTask(roleOn(ctx, task.projectId))) return { error: "You do not have permission to delete this task" };
        const deleted = await deleteTaskRow(task.projectId, taskId, ctx.userId);
        return deleted ? { deleted: deleted.title } : NOT_FOUND;
      },
    }),
  };
}

/** The tool set for one chat, sized by the caller's capability ceiling; every call re-checks per project. */
export function getTools(ctx: ChatContext) {
  return {
    ...readTools(ctx),
    ...createTool(ctx),
    ...(canChangeStatus(ctx.role) ? writeTools(ctx) : {}),
    ...(canDeleteTask(ctx.role) ? deleteTool(ctx) : {}),
  };
}
