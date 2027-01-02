import { keepUnchanged } from "@/lib/live-answer";
import { claudeSessionIdSchema, sessionDirectorySchema } from "@/lib/schemas/session";
import { NO_SESSION } from "@/lib/schemas/task";
import type { TaskCreator, TaskTeam } from "@/lib/types";

const IDLE_AFTER_MS = 2 * 60 * 60 * 1000;

export type SessionState = "running" | "idle" | "ended";

export const sessionStateLabels: Record<SessionState, string> = {
  running: "Running",
  idle: "Idle",
  ended: "Ended",
};

interface SessionTimes {
  lastSeenAt: Date | string;
  endedAt: Date | string | null;
}

interface ResumableSession {
  directory: string | null;
  claudeSessionId: string | null;
}

interface StoredSession extends ResumableSession {
  id: string;
  name: string;
  repositoryId: string | null;
  lastSeenAt: Date;
  endedAt: Date | null;
}

export interface SessionEntry {
  id: string;
  name: string;
  state: SessionState;
  repositoryId: string | null;
  resumeCommand: string | null;
  lastSeenAt: string;
  endedAt: string | null;
}

export interface SessionListItem extends SessionEntry {
  startedBy: { id: string; name: string };
  mayEnd: boolean;
  taskCount: number;
  waitingCount: number;
}

export function withEndedSession<T extends Pick<SessionListItem, "id" | "state" | "endedAt" | "mayEnd">>(
  sessions: readonly T[],
  { id, endedAt }: Pick<SessionEntry, "id" | "endedAt">,
): T[] {
  const others = sessions.filter((session) => session.id !== id);
  const ended = sessions.filter((session) => session.id === id).map((session) => ({ ...session, endedAt, state: "ended" as const, mayEnd: false }));
  return [...others.filter((session) => session.endedAt === null), ...ended, ...others.filter((session) => session.endedAt !== null)];
}

export function sessionEndText(name: string): string {
  return `End ${name}? Its tasks keep the session. It still gets new comments if it is open on its computer, otherwise when it is resumed.`;
}

export function taskCountText(count: number): string {
  return count === 1 ? "1 task" : `${count} tasks`;
}

export function waitingText(count: number): string | null {
  if (count === 0) return null;
  return count === 1 ? "1 comment waits" : `${count} comments wait`;
}

interface SessionReading {
  readSeq: number;
  since: Date | string | null;
}

export type TaskSession = SessionEntry & SessionReading;

interface DeliverableComment {
  createdVia: TaskCreator | null;
  seq: number | null;
  authorTeam: TaskTeam | null;
  createdAt: Date | string;
}

export type CommentDelivery = "waiting" | "read" | "notSent";

export const commentDeliveryLabels: Record<CommentDelivery, string> = {
  waiting: "Waiting for the session",
  read: "Read by the session",
  notSent: "Not sent to the session",
};

export function commentDelivery(
  { createdVia, seq, authorTeam, createdAt }: DeliverableComment,
  reading: SessionReading | null,
): CommentDelivery | null {
  if (!reading?.since || seq === null || createdVia !== "person") return null;
  if (new Date(createdAt) < new Date(reading.since)) return null;
  if (authorTeam !== "agency") return "notSent";
  return seq > reading.readSeq ? "waiting" : "read";
}

export function commentHint({ endedAt }: Pick<SessionEntry, "endedAt">): string {
  return endedAt === null
    ? "The session of this task gets your comment."
    : "The session of this task has ended. It gets your comment if it is still open on its computer, otherwise when it is resumed.";
}

export function sessionState({ lastSeenAt, endedAt }: SessionTimes, now: Date): SessionState {
  if (endedAt !== null) return "ended";
  return now.getTime() - new Date(lastSeenAt).getTime() < IDLE_AFTER_MS ? "running" : "idle";
}

export function resumeCommand({ directory, claudeSessionId }: ResumableSession): string | null {
  if (!claudeSessionIdSchema.safeParse(claudeSessionId).success) return null;
  const resume = `claude --resume ${claudeSessionId}`;
  return sessionDirectorySchema.safeParse(directory).success ? `cd '${directory}' && ${resume}` : resume;
}

export function sessionEntry(session: StoredSession, now: Date = new Date()): SessionEntry {
  return {
    id: session.id,
    name: session.name,
    state: sessionState(session, now),
    repositoryId: session.repositoryId,
    resumeCommand: resumeCommand(session),
    lastSeenAt: session.lastSeenAt.toISOString(),
    endedAt: session.endedAt?.toISOString() ?? null,
  };
}

export function onlySeenAgain<T extends Pick<SessionEntry, "id" | "lastSeenAt">>(shown: readonly T[], fresh: readonly T[]): boolean {
  const withoutLastSeen = (sessions: readonly T[]) => sessions.map((session) => ({ ...session, lastSeenAt: null }));
  const before = withoutLastSeen(shown);
  return keepUnchanged(before, withoutLastSeen(fresh)) === before;
}

export function sessionEntries(sessions: readonly StoredSession[], now: Date = new Date()): SessionEntry[] {
  return sessions.map((session) => sessionEntry(session, now));
}

export function knownSessionIds(filter: readonly string[] | undefined, sessionIds: readonly string[]): string[] | undefined {
  if (sessionIds.length === 0) return undefined;
  const known = filter?.filter((id) => id === NO_SESSION || sessionIds.includes(id)) ?? [];
  return known.length > 0 ? known : undefined;
}

export function sessionFilterName(id: string, sessions: readonly Pick<SessionEntry, "id" | "name">[]): string {
  if (id === NO_SESSION) return "No session";
  return sessions.find((session) => session.id === id)?.name ?? "Ended session";
}

export function openSession(sessionId: string | null, sessions: readonly SessionEntry[]): SessionEntry | undefined {
  return sessions.find(({ id, endedAt }) => id === sessionId && endedAt === null);
}
