import { and, asc, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { chatMessages, conversations, type Conversation, type MessageRole } from "@/db/schema";
import { DataError } from "./errors";

export interface StoredMessage {
  id: string;
  role: MessageRole;
  parts: unknown;
}

/** Returns the conversation with this id, creating it on first use. Ids are client-chosen, so
 *  one that already belongs to someone else (or another agency) is refused. */
export async function ensureConversation(id: string, agencyId: string, userId: string): Promise<Conversation> {
  const [existing] = await db.select().from(conversations).where(eq(conversations.id, id)).limit(1);
  if (existing) {
    if (existing.userId !== userId || existing.agencyId !== agencyId) {
      throw new DataError("forbidden", "This conversation belongs to someone else");
    }
    return existing;
  }
  const [created] = await db.insert(conversations).values({ id, agencyId, userId }).returning();
  return created;
}

/** Appends a message; a replayed id is ignored so retries stay idempotent. */
export async function appendMessage(conversationId: string, message: StoredMessage): Promise<void> {
  await db
    .insert(chatMessages)
    .values({ id: message.id, conversationId, role: message.role, parts: message.parts })
    .onConflictDoNothing({ target: chatMessages.id });
  await db.update(conversations).set({ updatedAt: new Date() }).where(eq(conversations.id, conversationId));
}

/** Deletes every message stored after the given one, so a retried turn replaces what followed it. */
export async function deleteMessagesAfter(conversationId: string, messageId: string): Promise<void> {
  const after = db
    .select({ seq: chatMessages.seq })
    .from(chatMessages)
    .where(and(eq(chatMessages.conversationId, conversationId), eq(chatMessages.id, messageId)));
  await db
    .delete(chatMessages)
    .where(and(eq(chatMessages.conversationId, conversationId), sql`${chatMessages.seq} > (${after})`));
}

export async function listMessages(conversationId: string): Promise<StoredMessage[]> {
  return db
    .select({ id: chatMessages.id, role: chatMessages.role, parts: chatMessages.parts })
    .from(chatMessages)
    .where(eq(chatMessages.conversationId, conversationId))
    .orderBy(asc(chatMessages.seq));
}

const ownedBy = (agencyId: string, userId: string, id: string) =>
  and(eq(conversations.id, id), eq(conversations.agencyId, agencyId), eq(conversations.userId, userId));

export async function getConversation(agencyId: string, userId: string, id: string): Promise<Conversation | null> {
  const [row] = await db.select().from(conversations).where(ownedBy(agencyId, userId, id)).limit(1);
  return row ?? null;
}

export type ConversationSummary = Omit<Conversation, "userId">;

/** The caller's conversations in one agency, most recently active first. */
export async function listConversations(agencyId: string, userId: string): Promise<ConversationSummary[]> {
  return db
    .select({
      id: conversations.id,
      agencyId: conversations.agencyId,
      title: conversations.title,
      createdAt: conversations.createdAt,
      updatedAt: conversations.updatedAt,
    })
    .from(conversations)
    .where(and(eq(conversations.agencyId, agencyId), eq(conversations.userId, userId)))
    .orderBy(desc(conversations.updatedAt), desc(conversations.createdAt), desc(conversations.id));
}

/** Titles are generated after the fact and do not count as activity. */
export async function setConversationTitle(id: string, title: string): Promise<void> {
  await db
    .update(conversations)
    .set({ title, updatedAt: sql`${conversations.updatedAt}` })
    .where(eq(conversations.id, id));
}

export async function deleteConversation(agencyId: string, userId: string, id: string): Promise<boolean> {
  const [removed] = await db.delete(conversations).where(ownedBy(agencyId, userId, id)).returning({ id: conversations.id });
  return removed !== undefined;
}
