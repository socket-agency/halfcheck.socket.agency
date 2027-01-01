import { z } from "zod";

const NAME_OF_THE_BUILT_IN_ENTRY = "general";

const repositoryNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(60)
  .refine((name) => name.toLowerCase() !== NAME_OF_THE_BUILT_IN_ENTRY, "General is the entry for tasks without a repository; choose another name");
const remoteSchema = z
  .string()
  .trim()
  .max(500)
  .transform((remote) => remote || null)
  .nullish();

export const createRepositorySchema = z.object({
  name: repositoryNameSchema,
  remote: remoteSchema,
});
export type CreateRepositoryInput = z.infer<typeof createRepositorySchema>;

export const updateRepositorySchema = createRepositorySchema.partial();
export type UpdateRepositoryInput = z.infer<typeof updateRepositorySchema>;
