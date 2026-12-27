import { z } from "zod";
import { projectStatuses } from "@/db/schema";
import { nameSchema } from "./common";
import { projectSlugSchema } from "./slug";

const descriptionSchema = z.string().trim().max(2000).nullish();

export const createProjectSchema = z.object({
  name: nameSchema,
  slug: projectSlugSchema,
  description: descriptionSchema,
});
export type CreateProjectInput = z.infer<typeof createProjectSchema>;

export const updateProjectSchema = z.object({
  name: nameSchema.optional(),
  slug: projectSlugSchema.optional(),
  description: descriptionSchema,
  status: z.enum(projectStatuses).optional(),
});
export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;
