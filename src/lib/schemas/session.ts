import { z } from "zod";

const claudeSessionIdSchema = z.string().uuid().optional();

export const startSessionSchema = z.object({
  name: z.string().trim().min(1, "Give the session a name").max(200, "A session name has at most 200 characters"),
  claudeSessionId: claudeSessionIdSchema.describe("The id of the Claude Code session, the id that `claude --resume` takes"),
  directory: z.string().trim().min(1).max(500).optional().describe("The directory that the session works in, as an absolute path"),
  host: z.string().trim().min(1).max(200).optional().describe("The name of the computer that the session runs on"),
  repositoryId: z.string().uuid().optional().describe("The id of the repository that the session works in, from list_repositories"),
});
export type StartSessionInput = z.infer<typeof startSessionSchema>;

export const sessionMessagesSchema = z.object({
  sessionId: z.string().uuid().optional().describe("The session id from start_session or list_sessions"),
  claudeSessionId: claudeSessionIdSchema.describe("The id of the Claude Code session, instead of sessionId; an id that is not recorded has no comments"),
  peek: z.boolean().optional().describe("Leave the comments unread; pass the returned throughSeq to mark_session_read once they are delivered"),
});

export const markSessionReadSchema = z.object({
  sessionId: z.string().uuid().describe("The session id from get_session_messages, start_session or list_sessions"),
  throughSeq: z.number().int().min(0).describe("The throughSeq from get_session_messages: every comment up to it counts as read"),
});
