import { claudeSessionIdSchema, sessionDirectorySchema } from "@/lib/schemas/session";

interface ResumableSession {
  directory: string | null;
  claudeSessionId: string | null;
}

export function resumeCommand({ directory, claudeSessionId }: ResumableSession): string | null {
  if (!claudeSessionIdSchema.safeParse(claudeSessionId).success) return null;
  const resume = `claude --resume ${claudeSessionId}`;
  return sessionDirectorySchema.safeParse(directory).success ? `cd '${directory}' && ${resume}` : resume;
}
