import { z } from "zod";
import { nameSchema } from "./common";
import { agencySlugSchema } from "./slug";

export const createAgencySchema = z.object({
  name: nameSchema,
  slug: agencySlugSchema,
});
export type CreateAgencyInput = z.infer<typeof createAgencySchema>;

/** The slug is part of every URL and stays fixed after creation. */
export const updateAgencySchema = z.object({
  name: nameSchema.optional(),
  allowClientApiKeys: z.boolean().optional(),
});
export type UpdateAgencyInput = z.infer<typeof updateAgencySchema>;
