import { z } from "zod";

const ABSOLUTE_PATH = /^(\/|[A-Za-z]:\\)/;
const UNSAFE_IN_A_COMMAND = /[`$;&|<>'"\p{Cc}\p{Cf}\u2028\u2029]/u;
const INVISIBLE_CHARACTER = /[\p{Cc}\p{Cf}\u2028\u2029]/u;
const HOST_NAME = /^[A-Za-z0-9][A-Za-z0-9.-]*$/;

export const claudeSessionIdSchema = z.string().uuid();

export const sessionDirectorySchema = z
  .string()
  .trim()
  .min(1)
  .max(500)
  .regex(ABSOLUTE_PATH, "The directory must be an absolute path")
  .refine((path) => !UNSAFE_IN_A_COMMAND.test(path), "The directory cannot contain quotes, invisible characters or any of ` $ ; & | < >");

const optionalClaudeSessionId = claudeSessionIdSchema.optional();

export const startSessionSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Give the session a name")
    .max(200, "A session name has at most 200 characters")
    .refine((name) => !INVISIBLE_CHARACTER.test(name), "A session name is one line without invisible characters"),
  claudeSessionId: optionalClaudeSessionId.describe("The id of the Claude Code session, the id that `claude --resume` takes"),
  directory: sessionDirectorySchema.optional().describe("The directory that the session works in, as an absolute path"),
  host: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .regex(HOST_NAME, "The host must be a plain host name")
    .optional()
    .describe("The name of the computer that the session runs on, as `hostname` prints it"),
  repositoryId: z.string().uuid().optional().describe("The id of the repository that the session works in, from list_repositories"),
});
export type StartSessionInput = z.infer<typeof startSessionSchema>;

export const sessionMessagesSchema = z.object({
  sessionId: z.string().uuid().optional().describe("The session id from start_session or list_sessions"),
  claudeSessionId: optionalClaudeSessionId.describe("The id of the Claude Code session, instead of sessionId; an id that is not recorded has no comments"),
  peek: z.boolean().optional().describe("Leave the comments unread; pass the returned throughSeq to mark_session_read once they are delivered"),
});

export const markSessionReadSchema = z.object({
  sessionId: z.string().uuid().describe("The session id from get_session_messages, start_session or list_sessions"),
  throughSeq: z.number().int().min(0).describe("The throughSeq from get_session_messages: every comment up to it counts as read"),
});

export const endSessionSchema = z.object({ ended: z.literal(true) });
