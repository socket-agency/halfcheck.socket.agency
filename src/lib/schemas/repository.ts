import { z } from "zod";

const NAME_OF_THE_BUILT_IN_ENTRY = "general";

const repositoryNameSchema = z
  .string()
  .trim()
  .min(1, "Give the repository a name")
  .max(60, "A repository name has at most 60 characters")
  .refine((name) => name.toLowerCase() !== NAME_OF_THE_BUILT_IN_ENTRY, "General is the entry for tasks without a repository; choose another name");
const remoteSchema = z
  .string()
  .trim()
  .max(500, "A git remote has at most 500 characters")
  .transform((remote) => remote || null)
  .nullish();

export const createRepositorySchema = z.object({
  name: repositoryNameSchema,
  remote: remoteSchema,
});
export type CreateRepositoryInput = z.infer<typeof createRepositorySchema>;

export const updateRepositorySchema = createRepositorySchema.partial();
export type UpdateRepositoryInput = z.infer<typeof updateRepositorySchema>;
