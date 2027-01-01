import { z } from "zod";

const repositoryNameSchema = z.string().trim().min(1).max(60);
const remoteSchema = z.string().trim().max(500).nullish();

export const createRepositorySchema = z.object({
  name: repositoryNameSchema,
  remote: remoteSchema,
});
export type CreateRepositoryInput = z.infer<typeof createRepositorySchema>;

export const updateRepositorySchema = createRepositorySchema.partial();
export type UpdateRepositoryInput = z.infer<typeof updateRepositorySchema>;
