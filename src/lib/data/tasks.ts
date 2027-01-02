import { and, asc, eq, ilike, inArray, isNull, lt, ne, or, sql, type SQL } from "drizzle-orm";
import { del } from "@vercel/blob";
import { db, type Executor } from "@/db";
import {
  agencies,
  attachments,
  notDeleted,
  projects,
  reviewKinds,
  tasks,
  taskStatuses,
  type ReviewKind,
  type Task,
  type TaskCreator,
  type TaskStatus,
} from "@/db/schema";
import type { AgentCreateTaskInput, AgentUpdateTaskInput, PlacedCreateTaskInput, MoveTaskInput, ReviewsInput, TaskFilters } from "@/lib/schemas/task";
import { NO_FEATURE, NO_REPOSITORY, NO_SESSION, UNASSIGNED } from "@/lib/schemas/task";
import { REVIEW_STATUS, reviewsSetBy, type ReviewSetter } from "@/lib/reviews";
import { logTaskChanges, logTaskEvent } from "@/lib/task-events";
import { resolveProjectAccess } from "./access";
import { announceChange, announceProject } from "./announce";
import { DataError } from "./errors";
import { assertProjectFeature } from "./features";
import { assertProjectRepository } from "./repositories";
import { assertProjectSession } from "./sessions";
import { agencyIdOfProject, deriveTeam, teamOf } from "./shared";

/** One project, a whole agency, or an explicit list of projects (a viewer's reach when they are not agency staff). */
export type TaskScope = { projectId: string } | { agencyId: string } | { projectIds: string[] };

type NewTaskInput = PlacedCreateTaskInput & Pick<AgentCreateTaskInput, "sessionId">;

const POSITION_GAP = 1000;

const priorityWeight = sql<number>`case ${tasks.priority} when 'low' then 0 when 'medium' then 1 when 'high' then 2 when 'urgent' then 3 end`;
const creatorRank = sql<number>`case ${tasks.createdVia} when 'person' then 0 when 'agent' then 2 else 1 end`;

function escapeLike(term: string): string {
  return term.replace(/[\\%_]/g, (c) => `\\${c}`);
}

export function scopeCondition(scope: TaskScope): SQL {
  if ("projectId" in scope) return eq(tasks.projectId, scope.projectId);
  if ("projectIds" in scope) {
    return scope.projectIds.length > 0 ? inArray(tasks.projectId, scope.projectIds) : sql`false`;
  }
  return inArray(
    tasks.projectId,
    db.select({ id: projects.id }).from(projects).where(eq(projects.agencyId, scope.agencyId)),
  );
}

function hasIdOrIsEmpty(
  column: typeof tasks.assignedTo | typeof tasks.repositoryId | typeof tasks.featureId | typeof tasks.sessionId,
  values: readonly string[],
  emptyValue: string,
): SQL {
  const ids = values.filter((value) => value !== emptyValue);
  const parts: SQL[] = [];
  if (ids.length) parts.push(inArray(column, ids));
  if (ids.length !== values.length) parts.push(isNull(column));
  return or(...parts)!;
}

function filterConditions(scope: TaskScope, filters: TaskFilters): SQL[] {
  const conditions: SQL[] = [];
  if (filters.status?.length) conditions.push(inArray(tasks.status, filters.status));
  if (filters.priority?.length) conditions.push(inArray(tasks.priority, filters.priority));
  if (filters.team?.length) conditions.push(inArray(tasks.team, filters.team));
  if ("agencyId" in scope && filters.projectId?.length) {
    conditions.push(inArray(tasks.projectId, filters.projectId));
  }
  if (filters.assignedTo?.length) conditions.push(hasIdOrIsEmpty(tasks.assignedTo, filters.assignedTo, UNASSIGNED));
  if (filters.repositoryId?.length) conditions.push(hasIdOrIsEmpty(tasks.repositoryId, filters.repositoryId, NO_REPOSITORY));
  if (filters.featureId?.length) conditions.push(hasIdOrIsEmpty(tasks.featureId, filters.featureId, NO_FEATURE));
  if (filters.sessionId?.length) conditions.push(hasIdOrIsEmpty(tasks.sessionId, filters.sessionId, NO_SESSION));
  if (filters.reviewOwed?.length) {
    const named = sql.join(
      filters.reviewOwed.map((kind) => sql`${kind}`),
      sql`, `,
    );
    conditions.push(eq(tasks.status, REVIEW_STATUS), sql`not (${tasks.reviewsPassed} @> array[${named}]::text[])`);
  }
  if (filters.overdue) {
    conditions.push(lt(tasks.dueDate, sql`current_date`), ne(tasks.status, "done"));
  }
  if (filters.search) {
    const pattern = `%${escapeLike(filters.search)}%`;
    conditions.push(or(ilike(tasks.title, pattern), ilike(tasks.description, pattern))!);
  }
  return conditions;
}

function orderClause(filters: TaskFilters, personFirst: boolean): SQL[] {
  const direction = filters.order === "desc" ? sql`desc` : sql`asc`;
  const column = {
    position: tasks.position,
    title: tasks.title,
    priority: priorityWeight,
    dueDate: tasks.dueDate,
    createdAt: tasks.createdAt,
    updatedAt: tasks.updatedAt,
  }[filters.sort];
  const samePriorityPersonFirst = personFirst && filters.sort === "priority" ? [asc(creatorRank)] : [];
  return [
    sql`${column} ${direction} nulls last`,
    ...samePriorityPersonFirst,
    asc(tasks.position),
    asc(tasks.createdAt),
    asc(tasks.id),
  ];
}

/** Live tasks of one project or of every project in an agency, filtered and sorted in SQL. */
export async function listTasks(
  scope: TaskScope,
  filters: TaskFilters,
  { personFirst }: { personFirst: boolean } = { personFirst: false },
): Promise<Task[]> {
  return db
    .select()
    .from(tasks)
    .where(and(scopeCondition(scope), notDeleted, ...filterConditions(scope, filters)))
    .orderBy(...orderClause(filters, personFirst));
}

export async function getTask(projectId: string, taskId: string, executor: Executor = db): Promise<Task | null> {
  const [task] = await executor
    .select()
    .from(tasks)
    .where(and(eq(tasks.projectId, projectId), eq(tasks.id, taskId), notDeleted))
    .limit(1);
  return task ?? null;
}

async function lockTask(taskId: string, tx: Executor): Promise<void> {
  await tx.select({ id: tasks.id }).from(tasks).where(eq(tasks.id, taskId)).for("no key update");
}

function assertDeployNoteFits(status: TaskStatus, deployNote: string | null | undefined): void {
  if (status !== "to_deploy" && deployNote) {
    throw new DataError("invalid", 'Only a task in "To Deploy" can say why it is not live yet');
  }
}

const REVIEW_SETTER_RULE: Record<ReviewKind, string> = {
  human: "The human review can only be marked by a person in the app, or through MCP on that person's word",
  opus: "The Opus review can only be marked by an AI reviewer through MCP",
  fable: "The Fable review can only be marked by an AI reviewer through MCP",
};

function reviewsAfter(
  existing: Task,
  status: TaskStatus,
  reviews: ReviewsInput | undefined,
  setter: ReviewSetter | undefined,
): ReviewKind[] {
  const named = reviewKinds.filter((kind) => reviews?.[kind] !== undefined);
  if (named.length > 0 && status !== REVIEW_STATUS) {
    throw new DataError("invalid", 'Only a task in "In Review" can pass or reopen a review');
  }
  const refused = named.find((kind) => !reviewsSetBy(setter).includes(kind));
  if (refused) throw new DataError("forbidden", REVIEW_SETTER_RULE[refused]);
  if (taskStatuses.indexOf(status) < taskStatuses.indexOf(REVIEW_STATUS)) return [];
  return reviewKinds.filter((kind) => reviews?.[kind] ?? existing.reviewsPassed.includes(kind));
}

async function logReviewChanges(
  existing: Task,
  reviews: ReviewsInput | undefined,
  reviewsPassed: readonly ReviewKind[],
  actorId: string,
  setter: ReviewSetter | undefined,
  executor: Executor,
): Promise<void> {
  for (const kind of reviewKinds) {
    const passed = reviewsPassed.includes(kind);
    if (passed === existing.reviewsPassed.includes(kind)) continue;
    const metadata = reviews?.[kind] === undefined ? { clearedByMove: true } : { via: setter };
    await logTaskEvent(
      { taskId: existing.id, actorId, type: "review_changed", newValue: { review: kind, passed }, metadata },
      executor,
    );
  }
}

async function topPosition(projectId: string, status: TaskStatus, executor: Executor): Promise<number> {
  const [row] = await executor
    .select({ min: sql<number | null>`min(${tasks.position})`.mapWith((v) => (v === null ? null : Number(v))) })
    .from(tasks)
    .where(and(eq(tasks.projectId, projectId), eq(tasks.status, status), notDeleted));
  return row?.min == null ? POSITION_GAP : row.min - POSITION_GAP;
}

async function bottomPosition(projectId: string, status: TaskStatus, executor: Executor): Promise<number> {
  const [row] = await executor
    .select({ max: sql<number | null>`max(${tasks.position})`.mapWith((v) => (v === null ? null : Number(v))) })
    .from(tasks)
    .where(and(eq(tasks.projectId, projectId), eq(tasks.status, status), notDeleted));
  return row?.max == null ? POSITION_GAP : row.max + POSITION_GAP;
}

/** Only agency staff and project members can be assigned or asked to review. */
async function assertProjectPerson(
  agencyId: string,
  projectId: string,
  userId: string | null | undefined,
  executor: Executor,
): Promise<void> {
  if (!userId) return;
  if ((await teamOf(agencyId, projectId, userId, executor)) === null) {
    throw new DataError("invalid", "That person is not part of this project");
  }
}

/** Derives `team` from the assignee. */
export async function createTask(
  projectId: string,
  input: NewTaskInput,
  actorId: string,
  createdVia: TaskCreator,
): Promise<Task> {
  const [task] = await createTasks(projectId, [input], actorId, createdVia);
  return task;
}

export async function createTasks(
  projectId: string,
  inputs: readonly NewTaskInput[],
  actorId: string,
  createdVia: TaskCreator,
): Promise<Task[]> {
  const agencyId = await agencyIdOfProject(projectId);
  if (!agencyId) throw new DataError("not_found", "Project not found");

  const created = await db.transaction(async (tx) => {
    const startedAt = Date.now();
    const lastFirst = inputs.map((input, index) => ({ input, createdAt: new Date(startedAt + index) })).reverse();
    const inserted: Task[] = [];
    for (const { input, createdAt } of lastFirst) {
      inserted.push(await insertTask(agencyId, projectId, input, actorId, createdVia, createdAt, tx));
    }
    return inserted.reverse();
  });
  announceChange({ agencyId, kind: "task", projectId });
  return created;
}

async function insertTask(
  agencyId: string,
  projectId: string,
  input: NewTaskInput,
  actorId: string,
  createdVia: TaskCreator,
  createdAt: Date,
  tx: Executor,
): Promise<Task> {
  await assertProjectPerson(agencyId, projectId, input.assignedTo, tx);
  await assertProjectPerson(agencyId, projectId, input.reviewerId, tx);
  await assertProjectRepository(projectId, input.repositoryId, tx);
  await assertProjectFeature(projectId, input.featureId, tx);
  await assertProjectSession(projectId, input.sessionId, tx);
  const team = input.team ?? (await deriveTeam(agencyId, projectId, input.assignedTo, tx));
  const [task] = await tx
    .insert(tasks)
    .values({
      projectId,
      title: input.title,
      description: input.description ?? null,
      status: input.status,
      priority: input.priority,
      assignedTo: input.assignedTo ?? null,
      reviewerId: input.reviewerId ?? null,
      team,
      dueDate: input.dueDate ?? null,
      repositoryId: input.repositoryId ?? null,
      featureId: input.featureId ?? null,
      sessionId: input.sessionId ?? null,
      sessionSince: input.sessionId ? sql`now()` : null,
      position: await (input.place === "bottom" ? bottomPosition : topPosition)(projectId, input.status, tx),
      createdBy: actorId,
      createdVia,
      createdAt,
      updatedAt: createdAt,
    })
    .returning();
  await logTaskEvent(
    {
      taskId: task.id,
      actorId,
      type: "task_created",
      newValue: {
        title: task.title,
        status: task.status,
        priority: task.priority,
        assignedTo: task.assignedTo,
        team: task.team,
        dueDate: task.dueDate,
        repositoryId: task.repositoryId,
        featureId: task.featureId,
      },
    },
    tx,
  );
  return task;
}

export interface UpdateTaskOptions {
  /** Re-checked against the row as it is inside the transaction, so a concurrent change cannot widen a right. */
  guard?: (task: Task) => boolean;
  reviewsBy?: ReviewSetter;
}

/** Applies the given fields, re-deriving `team` when the assignee moves, and logs each change. */
export async function updateTask(
  projectId: string,
  taskId: string,
  input: AgentUpdateTaskInput,
  actorId: string,
  options: UpdateTaskOptions = {},
): Promise<Task | null> {
  const updated = await db.transaction(async (tx) => {
    await lockTask(taskId, tx);
    const existing = await getTask(projectId, taskId, tx);
    if (!existing) return null;
    if (options.guard && !options.guard(existing)) {
      throw new DataError("forbidden", "You can no longer edit this task");
    }

    const updates: Partial<Task> = {};
    for (const [key, value] of Object.entries(input)) {
      if (value !== undefined) (updates as Record<string, unknown>)[key] = value;
    }
    if (input.status !== undefined && input.status !== existing.status) {
      updates.position = await topPosition(projectId, input.status, tx);
    }
    const status = input.status ?? existing.status;
    assertDeployNoteFits(status, input.deployNote);
    const waitsForDeploy = status === "to_deploy";
    if (waitsForDeploy && input.deployNote !== undefined) updates.deployNote = input.deployNote || null;
    else delete updates.deployNote;
    const dropsDeployNote = !waitsForDeploy && existing.deployNote !== null;
    const reviewsPassed = reviewsAfter(existing, status, input.reviews, options.reviewsBy);
    delete (updates as { reviews?: ReviewsInput }).reviews;
    if (input.repositoryId !== existing.repositoryId) await assertProjectRepository(projectId, input.repositoryId, tx);
    if (input.featureId !== existing.featureId) await assertProjectFeature(projectId, input.featureId, tx);
    const changesSession = input.sessionId !== undefined && input.sessionId !== existing.sessionId;
    if (changesSession) await assertProjectSession(projectId, input.sessionId, tx);
    if (input.assignedTo !== undefined || input.reviewerId !== undefined) {
      const agencyId = (await agencyIdOfProject(projectId, tx))!;
      await assertProjectPerson(agencyId, projectId, input.assignedTo, tx);
      await assertProjectPerson(agencyId, projectId, input.reviewerId, tx);
      if (input.assignedTo !== undefined && input.team === undefined) {
        updates.team = await deriveTeam(agencyId, projectId, input.assignedTo, tx);
      }
    }

    const [task] = await tx
      .update(tasks)
      .set({
        ...updates,
        ...(dropsDeployNote ? { deployNote: null } : {}),
        ...(changesSession ? { sessionSince: input.sessionId ? sql`now()` : null } : {}),
        reviewsPassed,
        updatedAt: new Date(),
      })
      .where(eq(tasks.id, taskId))
      .returning();
    await logTaskChanges(existing, updates, actorId, tx);
    await logReviewChanges(existing, input.reviews, reviewsPassed, actorId, options.reviewsBy, tx);
    return task;
  });
  if (updated) announceProject(projectId, "task");
  return updated;
}

/** Soft-deletes the task, drops its attachment rows and logs it; blobs are removed best-effort. */
export async function deleteTask(projectId: string, taskId: string, actorId: string): Promise<Task | null> {
  const result = await db.transaction(async (tx) => {
    await lockTask(taskId, tx);
    const existing = await getTask(projectId, taskId, tx);
    if (!existing) return null;

    const blobs = await tx
      .delete(attachments)
      .where(eq(attachments.taskId, taskId))
      .returning({ url: attachments.url });
    const [task] = await tx
      .update(tasks)
      .set({ isDeleted: true, deletedAt: new Date(), updatedAt: new Date() })
      .where(eq(tasks.id, taskId))
      .returning();
    await logTaskEvent({ taskId, actorId, type: "task_deleted" }, tx);
    return { task, urls: blobs.map((b) => b.url) };
  });
  if (!result) return null;
  announceProject(projectId, "task");

  if (result.urls.length > 0) {
    await del(result.urls).catch((err: unknown) => {
      console.error(`Failed to delete blobs for task ${taskId}`, err);
    });
  }
  return result.task;
}

async function columnOf(projectId: string, status: TaskStatus, executor: Executor): Promise<Task[]> {
  return executor
    .select()
    .from(tasks)
    .where(and(eq(tasks.projectId, projectId), eq(tasks.status, status), notDeleted))
    .orderBy(asc(tasks.position), asc(tasks.createdAt), asc(tasks.id));
}

/**
 * Places the task right after `afterId` (or at the top) in the target column.
 * Positions use the midpoint between neighbours; when the gap closes the whole
 * column is renumbered with 1000-gaps, hidden tasks included.
 */
export async function moveTask(
  projectId: string,
  taskId: string,
  target: MoveTaskInput,
  actorId: string,
  options: Pick<UpdateTaskOptions, "reviewsBy"> = {},
): Promise<{ task: Task; column: Task[] } | null> {
  const moved = await db.transaction(async (tx) => {
    await lockTask(taskId, tx);
    const existing = await getTask(projectId, taskId, tx);
    if (!existing) return null;
    assertDeployNoteFits(target.status, target.deployNote);
    const reviewsPassed = reviewsAfter(existing, target.status, target.reviews, options.reviewsBy);
    if (target.afterId === taskId) throw new DataError("invalid", "A task cannot be placed after itself");

    const others = (await columnOf(projectId, target.status, tx)).filter((t) => t.id !== taskId);
    let index = 0;
    if (target.afterId !== null) {
      const anchor = others.findIndex((t) => t.id === target.afterId);
      if (anchor === -1) throw new DataError("invalid", "The anchor task is not in the target column");
      index = anchor + 1;
    }

    const prev = others[index - 1]?.position;
    const next = others[index]?.position;
    let position: number;
    if (prev === undefined && next === undefined) position = POSITION_GAP;
    else if (prev === undefined) position = next! - POSITION_GAP;
    else if (next === undefined) position = prev + POSITION_GAP;
    else if (next - prev < 2) {
      const ordered = [...others.slice(0, index), existing, ...others.slice(index)];
      for (const [i, t] of ordered.entries()) {
        await tx
          .update(tasks)
          .set({ position: (i + 1) * POSITION_GAP, updatedAt: sql`${tasks.updatedAt}` })
          .where(eq(tasks.id, t.id));
      }
      position = (index + 1) * POSITION_GAP;
    } else position = Math.floor((prev + next) / 2);

    const note = target.deployNote === undefined ? {} : { deployNote: target.deployNote || null };
    const [task] = await tx
      .update(tasks)
      .set({
        status: target.status,
        position,
        ...(target.status === "to_deploy" ? note : { deployNote: null }),
        reviewsPassed,
        updatedAt: new Date(),
      })
      .where(eq(tasks.id, taskId))
      .returning();
    if (existing.status !== target.status) {
      await logTaskEvent(
        { taskId, actorId, type: "status_changed", oldValue: existing.status, newValue: target.status },
        tx,
      );
    }
    if (target.status === "to_deploy") await logTaskChanges(existing, note, actorId, tx);
    await logReviewChanges(existing, target.reviews, reviewsPassed, actorId, options.reviewsBy, tx);
    return { task, column: await columnOf(projectId, target.status, tx) };
  });
  if (moved) announceProject(projectId, "task");
  return moved;
}

/** A live task by id, provided it sits in one of the given projects (the caller's reach). */
export async function findTaskAcrossProjects(projectIds: string[], taskId: string): Promise<Task | null> {
  if (projectIds.length === 0) return null;
  const [task] = await db
    .select()
    .from(tasks)
    .where(and(inArray(tasks.projectId, projectIds), eq(tasks.id, taskId), notDeleted))
    .limit(1);
  return task ?? null;
}

export interface TaskLocation {
  agencySlug: string;
  projectSlug: string;
}

/** Where a task lives, for callers that only have its id, provided the user can open that project. */
export async function locateTask(userId: string, taskId: string): Promise<TaskLocation | null> {
  const [row] = await db
    .select({ agencySlug: agencies.slug, projectSlug: projects.slug })
    .from(tasks)
    .innerJoin(projects, eq(tasks.projectId, projects.id))
    .innerJoin(agencies, eq(projects.agencyId, agencies.id))
    .where(and(eq(tasks.id, taskId), notDeleted))
    .limit(1);
  if (!row) return null;
  const access = await resolveProjectAccess(userId, row.agencySlug, row.projectSlug);
  return access ? row : null;
}
