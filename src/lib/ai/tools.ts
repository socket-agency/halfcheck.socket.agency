import { tool } from "ai";
import { z } from "zod";
import { reviewKinds, taskPriorities, taskStatuses, taskTeams, type Task } from "@/db/schema";
import { isDataError } from "@/lib/data/errors";
import { listProjectPeople } from "@/lib/data/members";
import { definedEntries } from "@/lib/data/shared";
import { getBoardSummary } from "@/lib/data/summary";
import { createTask as createTaskRow, deleteTask as deleteTaskRow, updateTask as updateTaskRow } from "@/lib/data/tasks";
import { allowedCreateStatus, canChangeStatus, canDeleteTask, canEditTask, filterClientUpdates, isAgencyStaff } from "@/lib/permissions";
import { assigneeFilterSchema, createTaskSchema, featureFilterSchema, repositoryFilterSchema, taskSortFields, updateTaskSchema } from "@/lib/schemas/task";
import type { ChatContext } from "./context";
import { NOT_FOUND, collectFeatures, collectRepositories, collectTasks, isToolError as isError, projectFor, reachableTask, roleOn, summarizeTask, today, visibleTask } from "./scope";

const projectSlugField = z.string().optional().describe("Project slug; defaults to the current project");

function readTools(ctx: ChatContext) {
  return {
    listTasks: tool({
      description: "List tasks, optionally filtered. Returns ids you can pass to other tools.",
      inputSchema: z.object({
        projectSlug: projectSlugField,
        status: z.enum(taskStatuses).optional(),
        priority: z.enum(taskPriorities).optional(),
        team: z.enum(taskTeams).optional().describe("Which side owns the task"),
        assignedTo: assigneeFilterSchema.optional().describe("A user id from listMembers, or 'none' for unassigned"),
        repositoryId: repositoryFilterSchema.optional().describe("A repository id from listRepositories, or 'none' for tasks without a repository"),
        featureId: featureFilterSchema.optional().describe("A feature id from listFeatures, or 'none' for tasks without a feature"),
        overdue: z.boolean().optional().describe("Only tasks past their due date and not done"),
        reviewOwed: z.enum(reviewKinds).optional().describe('Only tasks in "In Review" that still owe this review'),
        search: z.string().max(200).optional().describe("Match against title and description"),
        sort: z.enum(taskSortFields).optional().describe("Default: the board's own order"),
        order: z.enum(["asc", "desc"]).optional().describe('Use "desc" with sort "priority" for the most pressing task first'),
      }),
      execute: async ({ projectSlug, overdue, ...filters }) => {
        const found = await collectTasks(ctx, projectSlug, { ...filters, overdue: overdue ? "1" : undefined });
        return isError(found) ? found : found.map((t) => summarizeTask(ctx, t));
      },
    }),

    getTask: tool({
      description: "Get full details of one task by id",
      inputSchema: z.object({ taskId: z.string().uuid() }),
      execute: async ({ taskId }) => {
        const task = await reachableTask(ctx, taskId);
        return task ? visibleTask(ctx, task) : NOT_FOUND;
      },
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

    listRepositories: tool({
      description:
        "Git repositories of the projects the user can see. A task belongs to at most one repository; pass its id as repositoryId to other tools. A task without a repository is shown under General",
      inputSchema: z.object({ projectSlug: z.string().optional().describe("Project slug; defaults to the current project, or to every project when none is open") }),
      execute: async ({ projectSlug }) => collectRepositories(ctx, projectSlug),
    }),

    listFeatures: tool({
      description:
        "Features of the projects the user can see. A feature is a named group of tasks inside one project, across its repositories. A task belongs to at most one feature; pass its id as featureId to other tools. A finished feature cannot be given to a task",
      inputSchema: z.object({ projectSlug: z.string().optional().describe("Project slug; defaults to the current project, or to every project when none is open") }),
      execute: async ({ projectSlug }) => collectFeatures(ctx, projectSlug),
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
          const task = await createTaskRow(project.id, { ...input, status: allowedCreateStatus(project.role, input.status) }, ctx.userId, "person");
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
      inputSchema: updateTaskSchema.omit({ reviews: true }).extend({ taskId: z.string().uuid() }),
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
      description: "A progress report: done, approved but not live yet (To Deploy), in progress, overdue and upcoming tasks",
      inputSchema: z.object({ projectSlug: projectSlugField, format: z.enum(["brief", "detailed"]).default("brief") }),
      execute: async ({ projectSlug, format }) => {
        const all = await collectTasks(ctx, projectSlug, {});
        if (isError(all)) return all;
        const day = today();
        const done = all.filter((t) => t.status === "done");
        const inProgress = all.filter((t) => t.status === "in_progress" || t.status === "in_review");
        const toDeploy = all.filter((t) => t.status === "to_deploy");
        const overdue = all.filter((t) => t.dueDate !== null && t.dueDate < day && t.status !== "done");
        const upcoming = all.filter((t) => t.dueDate !== null && t.dueDate >= day && t.status !== "done");
        const completionRate = all.length ? `${Math.round((done.length / all.length) * 100)}%` : "0%";
        if (format === "brief") {
          return { total: all.length, completed: done.length, toDeploy: toDeploy.length, inProgress: inProgress.length, overdue: overdue.length, completionRate };
        }
        const brief = (list: Task[]) => list.map((t) => summarizeTask(ctx, t));
        return { total: all.length, completionRate, completed: brief(done), toDeploy: brief(toDeploy), inProgress: brief(inProgress), overdue: brief(overdue), upcoming: brief(upcoming) };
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
