import { and, asc, desc, eq, inArray, lt, ne, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { notDeleted, projects, tasks, users, type TaskPriority, type TaskStatus, type TaskTeam } from "@/db/schema";
import type { TaskScope } from "./tasks";

export type StalenessLevel = "aging" | "stale" | "abandoned";

export interface StaleTask {
  id: string;
  projectId: string;
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
  updatedAt: Date;
  daysSinceUpdate: number;
  stalenessLevel: StalenessLevel;
}

export interface ProjectSummary {
  id: string;
  name: string;
  slug: string;
  total: number;
  done: number;
  overdue: number;
}

export interface BoardSummary {
  total: number;
  done: number;
  /** Percentage of live tasks that are done. */
  completionRate: number;
  overdue: number;
  byStatus: Partial<Record<TaskStatus, number>>;
  byPriority: Partial<Record<TaskPriority, number>>;
  byTeam: Partial<Record<TaskTeam, number>>;
  byAssignedTo: Array<{ userId: string | null; name: string | null; count: number }>;
  recentlyCompleted: Array<{ id: string; projectId: string; title: string; updatedAt: Date }>;
  /** Worst first. */
  staleTasks: StaleTask[];
  /** 0 (nothing stale) to 100 (every active task abandoned). */
  stalenessScore: number;
  /** Only for agency-wide summaries. */
  byProject?: ProjectSummary[];
}

const STALENESS_THRESHOLDS: Record<StalenessLevel, number> = { aging: 7, stale: 14, abandoned: 30 };
const STALENESS_WEIGHTS: Record<StalenessLevel, number> = { aging: 1, stale: 3, abandoned: 5 };
const STALENESS_RANK: Record<StalenessLevel, number> = { abandoned: 0, stale: 1, aging: 2 };
const DAY_MS = 24 * 60 * 60 * 1000;

function stalenessLevel(days: number): StalenessLevel | null {
  if (days >= STALENESS_THRESHOLDS.abandoned) return "abandoned";
  if (days >= STALENESS_THRESHOLDS.stale) return "stale";
  if (days >= STALENESS_THRESHOLDS.aging) return "aging";
  return null;
}

const count = sql<number>`count(*)`.mapWith(Number);
const isOverdue = and(lt(tasks.dueDate, sql`current_date`), ne(tasks.status, "done"))!;
const isDone = eq(tasks.status, "done");

function scopeCondition(scope: TaskScope): SQL {
  if ("projectId" in scope) return eq(tasks.projectId, scope.projectId);
  return inArray(
    tasks.projectId,
    db.select({ id: projects.id }).from(projects).where(eq(projects.agencyId, scope.agencyId)),
  );
}

async function groupCounts<K extends string>(where: SQL, column: typeof tasks.status | typeof tasks.priority | typeof tasks.team) {
  const rows = await db.select({ key: column, count }).from(tasks).where(where).groupBy(column);
  return Object.fromEntries(rows.map((r) => [r.key, r.count])) as Partial<Record<K, number>>;
}

async function projectBreakdown(agencyId: string): Promise<ProjectSummary[]> {
  return db
    .select({
      id: projects.id,
      name: projects.name,
      slug: projects.slug,
      total: sql<number>`count(${tasks.id})`.mapWith(Number),
      done: sql<number>`count(${tasks.id}) filter (where ${isDone})`.mapWith(Number),
      overdue: sql<number>`count(${tasks.id}) filter (where ${isOverdue})`.mapWith(Number),
    })
    .from(projects)
    .leftJoin(tasks, and(eq(tasks.projectId, projects.id), notDeleted))
    .where(eq(projects.agencyId, agencyId))
    .groupBy(projects.id)
    .orderBy(asc(projects.name), asc(projects.id));
}

/** Aggregates one project or a whole agency without loading every task. */
export async function getBoardSummary(scope: TaskScope): Promise<BoardSummary> {
  const live = and(scopeCondition(scope), notDeleted)!;
  const now = new Date();

  const [byStatus, byPriority, byTeam, assigneeRows, [overdueRow], [activeRow], recentlyCompleted, staleRows] =
    await Promise.all([
      groupCounts<TaskStatus>(live, tasks.status),
      groupCounts<TaskPriority>(live, tasks.priority),
      groupCounts<TaskTeam>(live, tasks.team),
      db
        .select({ userId: tasks.assignedTo, name: users.name, count })
        .from(tasks)
        .leftJoin(users, eq(tasks.assignedTo, users.id))
        .where(live)
        .groupBy(tasks.assignedTo, users.name)
        .orderBy(desc(count)),
      db.select({ count }).from(tasks).where(and(live, isOverdue)),
      db.select({ count }).from(tasks).where(and(live, ne(tasks.status, "done"))),
      db
        .select({ id: tasks.id, projectId: tasks.projectId, title: tasks.title, updatedAt: tasks.updatedAt })
        .from(tasks)
        .where(and(live, isDone))
        .orderBy(desc(tasks.updatedAt), desc(tasks.id))
        .limit(5),
      db
        .select({
          id: tasks.id,
          projectId: tasks.projectId,
          title: tasks.title,
          status: tasks.status,
          priority: tasks.priority,
          updatedAt: tasks.updatedAt,
        })
        .from(tasks)
        .where(
          and(
            live,
            ne(tasks.status, "done"),
            lt(tasks.updatedAt, new Date(now.getTime() - STALENESS_THRESHOLDS.aging * DAY_MS)),
          ),
        )
        .orderBy(asc(tasks.updatedAt), asc(tasks.id)),
    ]);

  const total = Object.values(byStatus).reduce((sum, n) => sum + n, 0);
  const done = byStatus.done ?? 0;

  const staleTasks: StaleTask[] = [];
  for (const row of staleRows) {
    const daysSinceUpdate = Math.floor((now.getTime() - row.updatedAt.getTime()) / DAY_MS);
    const level = stalenessLevel(daysSinceUpdate);
    if (level) staleTasks.push({ ...row, daysSinceUpdate, stalenessLevel: level });
  }
  staleTasks.sort(
    (a, b) => STALENESS_RANK[a.stalenessLevel] - STALENESS_RANK[b.stalenessLevel] || b.daysSinceUpdate - a.daysSinceUpdate,
  );
  const active = activeRow?.count ?? 0;
  const weighted = staleTasks.reduce((sum, t) => sum + STALENESS_WEIGHTS[t.stalenessLevel], 0);
  const stalenessScore = active > 0 ? Math.round((weighted / (active * STALENESS_WEIGHTS.abandoned)) * 100) : 0;

  const summary: BoardSummary = {
    total,
    done,
    completionRate: total > 0 ? Math.round((done / total) * 100) : 0,
    overdue: overdueRow?.count ?? 0,
    byStatus,
    byPriority,
    byTeam,
    byAssignedTo: assigneeRows.map((r) => ({ userId: r.userId, name: r.userId === null ? null : r.name, count: r.count })),
    recentlyCompleted,
    staleTasks,
    stalenessScore,
  };
  if ("agencyId" in scope) summary.byProject = await projectBreakdown(scope.agencyId);
  return summary;
}
