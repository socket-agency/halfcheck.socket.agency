import { z } from "zod";
import { emailSchema, passwordSchema, userNameSchema } from "./common";

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1),
});
export type LoginInput = z.infer<typeof loginSchema>;

/**
 * A person can rename themselves. The sign-in email is not editable: taking an
 * address needs proof of control over it, which a confirmation link will give.
 */
export const updateProfileSchema = z.strictObject({ name: userNameSchema });
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: passwordSchema,
});
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
