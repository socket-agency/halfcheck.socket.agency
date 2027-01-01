import { z } from "zod";

export const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(16),
  ANTHROPIC_API_KEY: z.string().startsWith("sk-ant-"),
  UPSTASH_REDIS_REST_URL: z.string().url(),
  UPSTASH_REDIS_REST_TOKEN: z.string().min(1),
  BLOB_READ_WRITE_TOKEN: z.string().optional(),
  NEXT_PUBLIC_APP_URL: z.string().url().optional(),
  RESEND_API_KEY: z.string().optional(),
  MAIL_FROM: z.string().optional(),
  CHANGE_FEED: z.literal("memory").optional(),
});

/**
 * Validates the environment. An Upstash database that was added through the
 * Vercel Marketplace exposes `KV_REST_API_URL` and `KV_REST_API_TOKEN`; those
 * fill in for the `UPSTASH_REDIS_REST_*` names when the latter are not set.
 */
export function readEnv(source: Record<string, string | undefined>) {
  if (source.VERCEL && source.CHANGE_FEED) {
    throw new Error("CHANGE_FEED must not be set on Vercel: its instances do not share memory");
  }
  return envSchema.parse({
    ...source,
    UPSTASH_REDIS_REST_URL: source.UPSTASH_REDIS_REST_URL || source.KV_REST_API_URL,
    UPSTASH_REDIS_REST_TOKEN: source.UPSTASH_REDIS_REST_TOKEN || source.KV_REST_API_TOKEN,
  });
}

export const env = readEnv(process.env);
