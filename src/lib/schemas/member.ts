import { z } from "zod";
import { agencyRoles, projectRoles } from "@/db/schema";
import { emailSchema, passwordSchema, userNameSchema } from "./common";

/**
 * Adding a member takes an email and a role, nothing else. An address with an
 * account joins at once; a new address gets an emailed invite. The objects are
 * strict so that a name or password sent for somebody else is refused instead
 * of being dropped unnoticed.
 */
export const addAgencyMemberSchema = z.strictObject({
  email: emailSchema,
  role: z.enum(agencyRoles),
});
export type AddAgencyMemberInput = z.infer<typeof addAgencyMemberSchema>;

export const updateAgencyMemberSchema = z.object({
  role: z.enum(agencyRoles),
});

export const addProjectMemberSchema = z.strictObject({
  email: emailSchema,
  role: z.enum(projectRoles),
});
export type AddProjectMemberInput = z.infer<typeof addProjectMemberSchema>;

export const updateProjectMemberSchema = z.object({
  role: z.enum(projectRoles),
});

/** The invited person's own choices; both are needed unless the address already has an account. */
export const acceptInviteSchema = z.object({
  token: z.string().min(1).max(200),
  name: userNameSchema.optional(),
  password: passwordSchema.optional(),
});
export type AcceptInviteInput = z.infer<typeof acceptInviteSchema>;
