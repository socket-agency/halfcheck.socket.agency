import { z } from "zod";
import { emailSchema, passwordSchema, userNameSchema } from "./common";

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1),
});
export type LoginInput = z.infer<typeof loginSchema>;

/** Changing the email re-authenticates; a rename does not. */
export const updateProfileSchema = z
  .object({
    name: userNameSchema.optional(),
    email: emailSchema.optional(),
    currentPassword: z.string().min(1).optional(),
  })
  .refine((v) => v.name !== undefined || v.email !== undefined, { message: "No fields to update" })
  .refine((v) => v.email === undefined || v.currentPassword !== undefined, {
    message: "Current password is required to change email",
    path: ["currentPassword"],
  });
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: passwordSchema,
});
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
