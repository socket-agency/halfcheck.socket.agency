import { z } from "zod";
import { agencyRoles, projectRoles } from "@/db/schema";
import { emailSchema, passwordSchema, userNameSchema } from "./common";

/**
 * Adding a member by email. When no account exists for the address the
 * data layer creates one, which needs `name` and `password`.
 */
const accountDetails = {
  name: userNameSchema.optional(),
  password: passwordSchema.optional(),
};

export const addAgencyMemberSchema = z.object({
  email: emailSchema,
  role: z.enum(agencyRoles),
  ...accountDetails,
});
export type AddAgencyMemberInput = z.infer<typeof addAgencyMemberSchema>;

export const updateAgencyMemberSchema = z.object({
  role: z.enum(agencyRoles),
});

export const addProjectMemberSchema = z.object({
  email: emailSchema,
  role: z.enum(projectRoles),
  ...accountDetails,
});
export type AddProjectMemberInput = z.infer<typeof addProjectMemberSchema>;

export const updateProjectMemberSchema = z.object({
  role: z.enum(projectRoles),
});
