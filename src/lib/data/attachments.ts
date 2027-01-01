import { and, asc, eq } from "drizzle-orm";
import { del, get } from "@vercel/blob";
import { db } from "@/db";
import { attachments, type Attachment } from "@/db/schema";
import { isVercelBlobUrl } from "@/lib/attachments";
import { isUniqueViolation } from "@/lib/http";
import { logTaskEvent } from "@/lib/task-events";
import { announceTask } from "./announce";
import { DataError } from "./errors";

export interface BlobDescriptor {
  url: string;
  pathname: string;
  filename: string;
  contentType: string;
  size: number;
}

/** Records an uploaded blob against its task. The same blob can belong to one task only. */
export async function registerAttachment(
  taskId: string,
  uploadedBy: string,
  blob: BlobDescriptor,
): Promise<Attachment> {
  try {
    const registered = await db.transaction(async (tx) => {
      const [attachment] = await tx.insert(attachments).values({ taskId, uploadedBy, ...blob }).returning();
      await logTaskEvent(
        {
          taskId,
          actorId: uploadedBy,
          type: "attachment_added",
          metadata: { attachmentId: attachment.id, filename: attachment.filename },
        },
        tx,
      );
      return attachment;
    });
    announceTask(taskId);
    return registered;
  } catch (err) {
    if (isUniqueViolation(err)) throw new DataError("conflict", "This file is already attached to a task");
    throw err;
  }
}

export async function listAttachments(taskId: string): Promise<Attachment[]> {
  return db.select().from(attachments).where(eq(attachments.taskId, taskId)).orderBy(asc(attachments.createdAt), asc(attachments.id));
}

export async function getAttachment(taskId: string, attachmentId: string): Promise<Attachment | null> {
  const [attachment] = await db
    .select()
    .from(attachments)
    .where(and(eq(attachments.taskId, taskId), eq(attachments.id, attachmentId)))
    .limit(1);
  return attachment ?? null;
}

export async function readStoredFile(attachment: Pick<Attachment, "url">): Promise<ReadableStream<Uint8Array> | null> {
  if (!isVercelBlobUrl(attachment.url)) return null;
  const stored = await get(attachment.url, { access: "private" });
  return stored && stored.statusCode === 200 ? stored.stream : null;
}

/** Deletes the row and logs it, then removes the blob best-effort. Null when not on this task. */
export async function removeAttachment(
  taskId: string,
  attachmentId: string,
  actorId: string,
): Promise<Attachment | null> {
  const removed = await db.transaction(async (tx) => {
    const [attachment] = await tx
      .delete(attachments)
      .where(and(eq(attachments.taskId, taskId), eq(attachments.id, attachmentId)))
      .returning();
    if (!attachment) return null;
    await logTaskEvent(
      {
        taskId,
        actorId,
        type: "attachment_removed",
        metadata: { attachmentId: attachment.id, filename: attachment.filename },
      },
      tx,
    );
    return attachment;
  });
  if (!removed) return null;
  announceTask(taskId);

  await del(removed.url).catch((err: unknown) => {
    console.error(`Failed to delete blob ${removed.url}`, err);
  });
  return removed;
}
