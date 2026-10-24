import { z } from "zod";
import { uuidSchema } from "./common";

/** Only plain text comes from the browser; assistant and tool parts are server history. */
const textPartSchema = z.object({
  type: z.literal("text"),
  text: z.string().trim().min(1).max(20_000),
});

export const chatMessageSchema = z.object({
  id: z.string().min(1).max(100),
  role: z.literal("user"),
  parts: z.array(textPartSchema).min(1).max(20),
});

export const chatRequestSchema = z.object({
  id: uuidSchema,
  agencySlug: z.string().min(1),
  projectSlug: z.string().min(1).optional(),
  message: chatMessageSchema,
});
export type ChatRequest = z.infer<typeof chatRequestSchema>;
