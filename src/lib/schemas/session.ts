import { z } from "zod";

export const startSessionSchema = z.object({
  name: z.string().trim().min(1, "Give the session a name").max(200, "A session name has at most 200 characters"),
  claudeSessionId: z.string().uuid().optional().describe("The id of the Claude Code session, the id that `claude --resume` takes"),
  directory: z.string().trim().min(1).max(500).optional().describe("The directory that the session works in, as an absolute path"),
  host: z.string().trim().min(1).max(200).optional().describe("The name of the computer that the session runs on"),
  repositoryId: z.string().uuid().optional().describe("The id of the repository that the session works in, from list_repositories"),
});
export type StartSessionInput = z.infer<typeof startSessionSchema>;
