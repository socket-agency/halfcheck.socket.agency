import { describe, expect, it } from "vitest";
import { envSchema } from "@/lib/env";

describe("env schema", () => {
  it("knows exactly the variables the app reads", () => {
    expect(Object.keys(envSchema.shape).sort()).toEqual([
      "ANTHROPIC_API_KEY",
      "BLOB_READ_WRITE_TOKEN",
      "DATABASE_URL",
      "JWT_SECRET",
      "NEXT_PUBLIC_APP_URL",
      "UPSTASH_REDIS_REST_TOKEN",
      "UPSTASH_REDIS_REST_URL",
    ]);
  });

  it("requires a real Anthropic key prefix and a long enough JWT secret", () => {
    const base = {
      DATABASE_URL: "postgresql://x",
      JWT_SECRET: "0123456789abcdef",
      ANTHROPIC_API_KEY: "sk-ant-x",
      UPSTASH_REDIS_REST_URL: "https://u.invalid",
      UPSTASH_REDIS_REST_TOKEN: "t",
    };
    expect(envSchema.safeParse(base).success).toBe(true);
    expect(envSchema.safeParse({ ...base, ANTHROPIC_API_KEY: "nope" }).success).toBe(false);
    expect(envSchema.safeParse({ ...base, JWT_SECRET: "short" }).success).toBe(false);
  });
});
