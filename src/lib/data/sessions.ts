import { and, asc, count, desc, eq, getTableColumns, gt, gte, inArray, isNotNull, isNull, lt, ne, or, sql } from "drizzle-orm";
import { db, type Executor } from "@/db";
import { agencyMembers, agentSessions, comments, notDeleted, projectMembers, projects, tasks, users, type AgentSession, type ProjectRole } from "@/db/schema";
import { effectiveRole, type EffectiveRole } from "@/lib/permissions";
import type { StartSessionInput } from "@/lib/schemas/session";
import type { SessionListItem } from "@/lib/session-view";
import { announceProject } from "./announce";
import { DataError } from "./errors";
import { assertProjectRepository } from "./repositories";
import { definedEntries, liveUser } from "./shared";

const openFirst = [sql`${agentSessions.endedAt} desc nulls first`, desc(agentSessions.lastSeenAt), desc(agentSessions.id)];

const ENDED_SESSIONS_LISTED = 50;

const notFound = () => new DataError("not_found", "Session not found");

const inProject = (projectId: string, sessionId: string) =>
  and(eq(agentSessions.projectId, projectId), eq(agentSessions.id, sessionId));

const highestCommentSeq = sql<number>`(select coalesce(max(${comments.seq}), 0) from ${comments})`;

interface StarterOnly {
  startedBy?: string;
}

const writableSession = (projectId: string, sessionId: string, { startedBy }: StarterOnly) =>
  and(inProject(projectId, sessionId), startedBy ? eq(agentSessions.startedBy, startedBy) : undefined);

async function refusal(projectId: string, sessionId: string, { startedBy }: StarterOnly, rule: string): Promise<DataError> {
  const exists = startedBy !== undefined && (await db.$count(agentSessions, inProject(projectId, sessionId))) > 0;
  return exists ? new DataError("forbidden", rule) : notFound();
}

export async function startSession(
  projectId: string,
  userId: string,
  input: StartSessionInput,
  { takesOver = false }: { takesOver?: boolean } = {},
): Promise<AgentSession> {
  const { name, claudeSessionId, directory, host, repositoryId } = input;
  const started = await db.transaction(async (tx) => {
    await assertProjectRepository(projectId, repositoryId, tx);
    const [session] = await tx
      .insert(agentSessions)
      .values({ projectId, startedBy: userId, name, claudeSessionId, directory, host, repositoryId, readSeq: highestCommentSeq })
      .onConflictDoUpdate({
        target: agentSessions.claudeSessionId,
        targetWhere: sql`${agentSessions.claudeSessionId} is not null`,
        set: { ...definedEntries({ name, directory, host, repositoryId }), lastSeenAt: sql`now()`, endedAt: null },
        setWhere: and(eq(agentSessions.projectId, projectId), takesOver ? undefined : eq(agentSessions.startedBy, userId)),
      })
      .returning();
    if (!session) throw new DataError("conflict", "This Claude Code session already belongs to another person or another project", "claudeSessionId");
    return session;
  });
  announceProject(projectId, "structure");
  return started;
}

export async function endSession(
  projectId: string,
  sessionId: string,
  starterOnly: StarterOnly = {},
): Promise<AgentSession> {
  const [ended] = await db
    .update(agentSessions)
    .set({ endedAt: sql`coalesce(${agentSessions.endedAt}, now())` })
    .where(writableSession(projectId, sessionId, starterOnly))
    .returning();
  if (!ended) {
    throw await refusal(projectId, sessionId, starterOnly, "Only the person who started this session, or an owner, manager or member, can end it");
  }
  announceProject(projectId, "structure");
  return ended;
}

const startedByLiveUser = and(eq(agentSessions.startedBy, users.id), liveUser);

export type ListedSession = AgentSession & { starterName: string };

export async function listSessions(projectId: string): Promise<ListedSession[]> {
  return db
    .select({ ...getTableColumns(agentSessions), starterName: users.name })
    .from(agentSessions)
    .innerJoin(users, startedByLiveUser)
    .where(eq(agentSessions.projectId, projectId))
    .orderBy(...openFirst);
}

export async function listOpenSessionsOfProjects(projectIds: string[]): Promise<AgentSession[]> {
  if (projectIds.length === 0) return [];
  return db
    .select(getTableColumns(agentSessions))
    .from(agentSessions)
    .innerJoin(users, startedByLiveUser)
    .where(and(inArray(agentSessions.projectId, projectIds), isNull(agentSessions.endedAt)))
    .orderBy(...openFirst);
}

export async function findSessionByClaudeId(projectIds: string[], claudeSessionId: string): Promise<AgentSession | null> {
  if (projectIds.length === 0) return null;
  const [session] = await db
    .select()
    .from(agentSessions)
    .where(and(inArray(agentSessions.projectId, projectIds), eq(agentSessions.claudeSessionId, claudeSessionId)))
    .limit(1);
  return session ?? null;
}

export async function getSession(projectId: string, sessionId: string): Promise<AgentSession | null> {
  const [session] = await db.select().from(agentSessions).where(inProject(projectId, sessionId)).limit(1);
  return session ?? null;
}

export async function namesOfSessions(sessionIds: readonly string[]): Promise<Map<string, string>> {
  if (sessionIds.length === 0) return new Map();
  const rows = await db
    .select({ id: agentSessions.id, name: agentSessions.name })
    .from(agentSessions)
    .where(inArray(agentSessions.id, [...new Set(sessionIds)]));
  return new Map(rows.map(({ id, name }) => [id, name]));
}

export async function touchSession(projectId: string, sessionId: string, starterOnly: StarterOnly = {}): Promise<void> {
  const [touched] = await db
    .update(agentSessions)
    .set({ lastSeenAt: sql`now()` })
    .where(writableSession(projectId, sessionId, starterOnly))
    .returning({ id: agentSessions.id });
  if (!touched && !(await getSession(projectId, sessionId))) throw notFound();
}

const wroteForTheTeam = or(isNotNull(agencyMembers.role), ne(projectMembers.role, "client"));

const waitingComments = () =>
  db
    .select({
      sessionId: tasks.sessionId,
      projectId: tasks.projectId,
      seq: comments.seq,
      taskId: comments.taskId,
      taskTitle: tasks.title,
      authorId: comments.authorId,
      authorName: users.name,
      agencyRole: agencyMembers.role,
      projectRole: sql<ProjectRole | null>`${projectMembers.role}`.as("project_role"),
      body: comments.body,
      createdAt: comments.createdAt,
    })
    .from(comments)
    .innerJoin(tasks, eq(comments.taskId, tasks.id))
    .innerJoin(agentSessions, eq(tasks.sessionId, agentSessions.id))
    .innerJoin(projects, eq(tasks.projectId, projects.id))
    .innerJoin(users, and(eq(comments.authorId, users.id), liveUser))
    .leftJoin(agencyMembers, and(eq(agencyMembers.agencyId, projects.agencyId), eq(agencyMembers.userId, comments.authorId)))
    .leftJoin(projectMembers, and(eq(projectMembers.projectId, tasks.projectId), eq(projectMembers.userId, comments.authorId)))
    .where(and(notDeleted, eq(comments.createdVia, "person"), gt(comments.seq, agentSessions.readSeq), gte(comments.createdAt, tasks.sessionSince), wroteForTheTeam))
    .as("waiting_comments");

export interface SessionMessage {
  seq: number;
  taskId: string;
  taskTitle: string;
  authorId: string;
  authorName: string;
  authorRole: EffectiveRole | null;
  body: string;
  createdAt: Date;
}

export async function unreadMessages(projectId: string, sessionId: string, starterOnly: StarterOnly = {}): Promise<SessionMessage[]> {
  await touchSession(projectId, sessionId, starterOnly);
  const waiting = waitingComments();
  const rows = await db
    .select({
      seq: waiting.seq,
      taskId: waiting.taskId,
      taskTitle: waiting.taskTitle,
      authorId: waiting.authorId,
      authorName: waiting.authorName,
      agencyRole: waiting.agencyRole,
      projectRole: waiting.projectRole,
      body: waiting.body,
      createdAt: waiting.createdAt,
    })
    .from(waiting)
    .where(eq(waiting.sessionId, sessionId))
    .orderBy(asc(waiting.seq));
  return rows.map(({ agencyRole, projectRole, ...message }) => ({ ...message, authorRole: effectiveRole({ agencyRole, projectRole }) }));
}

export type SessionWithCounts = ListedSession & Pick<SessionListItem, "taskCount" | "waitingCount">;

export async function listSessionsWithCounts(projectId: string): Promise<SessionWithCounts[]> {
  const waiting = waitingComments();
  const waitingCounts = db
    .select({ sessionId: waiting.sessionId, total: count().as("waiting_total") })
    .from(waiting)
    .where(eq(waiting.projectId, projectId))
    .groupBy(waiting.sessionId)
    .as("waiting_counts");
  const taskCounts = db
    .select({ sessionId: tasks.sessionId, total: count().as("task_total") })
    .from(tasks)
    .where(and(eq(tasks.projectId, projectId), notDeleted))
    .groupBy(tasks.sessionId)
    .as("task_counts");
  const endedLast = db
    .select({ id: agentSessions.id })
    .from(agentSessions)
    .where(and(eq(agentSessions.projectId, projectId), isNotNull(agentSessions.endedAt)))
    .orderBy(...openFirst)
    .limit(ENDED_SESSIONS_LISTED);
  return db
    .select({
      ...getTableColumns(agentSessions),
      starterName: users.name,
      taskCount: sql<number>`coalesce(${taskCounts.total}, 0)`.mapWith(Number),
      waitingCount: sql<number>`coalesce(${waitingCounts.total}, 0)`.mapWith(Number),
    })
    .from(agentSessions)
    .innerJoin(users, startedByLiveUser)
    .leftJoin(taskCounts, eq(taskCounts.sessionId, agentSessions.id))
    .leftJoin(waitingCounts, eq(waitingCounts.sessionId, agentSessions.id))
    .where(and(eq(agentSessions.projectId, projectId), or(isNull(agentSessions.endedAt), inArray(agentSessions.id, endedLast))))
    .orderBy(...openFirst);
}

const highestSeqOnTasksOf = (sessionId: string) =>
  sql`(select coalesce(max(${comments.seq}), 0) from ${comments} inner join ${tasks} on ${comments.taskId} = ${tasks.id} where ${tasks.sessionId} = ${sessionId})`;

export async function markRead(
  projectId: string,
  sessionId: string,
  throughSeq: number,
  starterOnly: StarterOnly = {},
): Promise<void> {
  const writable = writableSession(projectId, sessionId, starterOnly);
  const existingSeq = sql<number>`least(${throughSeq}::bigint, ${highestSeqOnTasksOf(sessionId)})`;
  const [raised] = await db
    .update(agentSessions)
    .set({ readSeq: existingSeq, lastSeenAt: sql`now()` })
    .where(and(writable, lt(agentSessions.readSeq, existingSeq)))
    .returning({ id: agentSessions.id });
  if (raised) {
    announceProject(projectId, "task");
    return;
  }
  const [touched] = await db.update(agentSessions).set({ lastSeenAt: sql`now()` }).where(writable).returning({ id: agentSessions.id });
  if (!touched) {
    throw await refusal(projectId, sessionId, starterOnly, "Only the person who started this session, or an owner or a manager, can mark its comments as read");
  }
}

export async function assertProjectSession(
  projectId: string,
  sessionId: string | null | undefined,
  executor: Executor = db,
): Promise<void> {
  if (!sessionId) return;
  const [session] = await executor
    .select({ id: agentSessions.id })
    .from(agentSessions)
    .where(inProject(projectId, sessionId))
    .limit(1)
    .for("key share");
  if (!session) throw new DataError("invalid", "That session is not part of this project");
}
