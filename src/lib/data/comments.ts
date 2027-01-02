import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { comments, users, type TaskCreator, type TaskTeam } from "@/db/schema";
import { logTaskEvent } from "@/lib/task-events";
import { announceTask } from "./announce";
import { teamLookupForTask } from "./shared";

export interface CommentWithAuthor {
  id: string;
  taskId: string;
  seq: number | null;
  body: string;
  createdVia: TaskCreator | null;
  createdAt: Date;
  authorId: string;
  authorName: string;
  authorTeam: TaskTeam | null;
}

const commentColumns = {
  id: comments.id,
  taskId: comments.taskId,
  seq: comments.seq,
  body: comments.body,
  createdVia: comments.createdVia,
  createdAt: comments.createdAt,
  authorId: comments.authorId,
  authorName: users.name,
};

export async function listComments(taskId: string): Promise<CommentWithAuthor[]> {
  const teamOf = await teamLookupForTask(taskId);
  const rows = await db
    .select(commentColumns)
    .from(comments)
    .innerJoin(users, eq(comments.authorId, users.id))
    .where(eq(comments.taskId, taskId))
    .orderBy(asc(comments.seq));
  return rows.map((row) => ({ ...row, authorTeam: teamOf(row.authorId) }));
}

export async function addComment(
  taskId: string,
  authorId: string,
  body: string,
  createdVia: TaskCreator,
): Promise<CommentWithAuthor> {
  const comment = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(comments)
      .values({ taskId, authorId, body, createdVia })
      .returning({
        id: comments.id,
        taskId: comments.taskId,
        seq: comments.seq,
        body: comments.body,
        createdVia: comments.createdVia,
        createdAt: comments.createdAt,
        authorId: comments.authorId,
      });
    await logTaskEvent({ taskId, actorId: authorId, type: "comment_added", metadata: { commentId: row.id } }, tx);
    return row;
  });
  announceTask(taskId);

  const [author] = await db.select({ name: users.name }).from(users).where(eq(users.id, authorId)).limit(1);
  const teamOf = await teamLookupForTask(taskId);
  return { ...comment, authorName: author?.name ?? "", authorTeam: teamOf(authorId) };
}
