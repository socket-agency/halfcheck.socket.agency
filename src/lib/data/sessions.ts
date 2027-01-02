import { and, asc, desc, eq, getTableColumns, gt, inArray, lt, sql } from "drizzle-orm";
import { db, type Executor } from "@/db";
import { agentSessions, comments, notDeleted, tasks, users, type AgentSession } from "@/db/schema";
import type { SessionReading } from "@/lib/session-view";
import type { StartSessionInput } from "@/lib/schemas/session";
import { announceProject } from "./announce";
import { DataError } from "./errors";
import { assertProjectRepository } from "./repositories";
import { definedEntries } from "./shared";

const openFirst = [sql`${agentSessions.endedAt} desc nulls first`, desc(agentSessions.lastSeenAt), desc(agentSessions.id)];

const notFound = () => new DataError("not_found", "Session not found");

const inProject = (projectId: string, sessionId: string) =>
  and(eq(agentSessions.projectId, projectId), eq(agentSessions.id, sessionId));

const highestCommentSeq = sql<number>`(select coalesce(max(${comments.seq}), 0) from ${comments})`;

const notYoursToEnd = () =>
  new DataError("forbidden", "Only the person who started this session, or an owner, manager or member, can end it");

async function isInProject(projectId: string, sessionId: string): Promise<boolean> {
  return (await db.$count(agentSessions, inProject(projectId, sessionId))) > 0;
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
  { startedBy }: { startedBy?: string } = {},
): Promise<AgentSession> {
  const [ended] = await db
    .update(agentSessions)
    .set({ endedAt: sql`coalesce(${agentSessions.endedAt}, now())` })
    .where(and(inProject(projectId, sessionId), startedBy ? eq(agentSessions.startedBy, startedBy) : undefined))
    .returning();
  if (!ended) throw startedBy && (await isInProject(projectId, sessionId)) ? notYoursToEnd() : notFound();
  announceProject(projectId, "structure");
  return ended;
}

export type ListedSession = AgentSession & { starterName: string };

export async function listSessions(projectId: string): Promise<ListedSession[]> {
  return db
    .select({ ...getTableColumns(agentSessions), starterName: users.name })
    .from(agentSessions)
    .innerJoin(users, eq(agentSessions.startedBy, users.id))
    .where(eq(agentSessions.projectId, projectId))
    .orderBy(...openFirst);
}

export async function listSessionsOfProjects(projectIds: string[]): Promise<AgentSession[]> {
  if (projectIds.length === 0) return [];
  return db.select().from(agentSessions).where(inArray(agentSessions.projectId, projectIds)).orderBy(...openFirst);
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

export async function getSessionReading(projectId: string, sessionId: string): Promise<SessionReading | null> {
  const [reading] = await db
    .select({ id: agentSessions.id, readSeq: agentSessions.readSeq, startedAt: agentSessions.startedAt })
    .from(agentSessions)
    .where(inProject(projectId, sessionId))
    .limit(1);
  return reading ?? null;
}

export async function touchSession(projectId: string, sessionId: string): Promise<AgentSession> {
  const [touched] = await db
    .update(agentSessions)
    .set({ lastSeenAt: sql`now()` })
    .where(inProject(projectId, sessionId))
    .returning();
  if (!touched) throw notFound();
  return touched;
}

export interface SessionMessage {
  seq: number;
  taskId: string;
  taskTitle: string;
  authorName: string;
  body: string;
  createdAt: Date;
}

export async function unreadMessages(projectId: string, sessionId: string): Promise<SessionMessage[]> {
  const { readSeq } = await touchSession(projectId, sessionId);
  return db
    .select({
      seq: comments.seq,
      taskId: comments.taskId,
      taskTitle: tasks.title,
      authorName: users.name,
      body: comments.body,
      createdAt: comments.createdAt,
    })
    .from(comments)
    .innerJoin(tasks, eq(comments.taskId, tasks.id))
    .innerJoin(users, eq(comments.authorId, users.id))
    .where(and(eq(tasks.sessionId, sessionId), notDeleted, eq(comments.createdVia, "person"), gt(comments.seq, readSeq)))
    .orderBy(asc(comments.seq));
}

export async function markRead(projectId: string, sessionId: string, throughSeq: number): Promise<void> {
  const [raised] = await db
    .update(agentSessions)
    .set({ readSeq: throughSeq, lastSeenAt: sql`now()` })
    .where(and(inProject(projectId, sessionId), lt(agentSessions.readSeq, throughSeq)))
    .returning({ id: agentSessions.id });
  if (raised) announceProject(projectId, "task");
  else await touchSession(projectId, sessionId);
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
