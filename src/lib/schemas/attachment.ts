import { z } from "zod";

/** What the browser sends after a client upload finished. Size, type and path come from the store. */
export const registerAttachmentSchema = z.object({
  url: z.string().url(),
  filename: z.string().trim().min(1).max(255),
});
export type RegisterAttachmentInput = z.infer<typeof registerAttachmentSchema>;
