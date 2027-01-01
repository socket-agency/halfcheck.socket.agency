import { describe, expect, it } from "vitest";
import { envSchema, readEnv } from "@/lib/env";

describe("env schema", () => {
  it("knows exactly the variables the app reads", () => {
    expect(Object.keys(envSchema.shape).sort()).toEqual([
      "ANTHROPIC_API_KEY",
      "BLOB_READ_WRITE_TOKEN",
      "CHANGE_FEED",
      "DATABASE_URL",
      "JWT_SECRET",
      "MAIL_FROM",
      "NEXT_PUBLIC_APP_URL",
      "RESEND_API_KEY",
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

  it("accepts the names that the Vercel Marketplace gives an Upstash database", () => {
    const fromMarketplace = {
      DATABASE_URL: "postgresql://x",
      JWT_SECRET: "0123456789abcdef",
      ANTHROPIC_API_KEY: "sk-ant-x",
      KV_REST_API_URL: "https://kv.invalid",
      KV_REST_API_TOKEN: "kv-token",
    };
    expect(readEnv(fromMarketplace)).toMatchObject({
      UPSTASH_REDIS_REST_URL: "https://kv.invalid",
      UPSTASH_REDIS_REST_TOKEN: "kv-token",
    });
    expect(
      readEnv({ ...fromMarketplace, UPSTASH_REDIS_REST_URL: "https://own.invalid", UPSTASH_REDIS_REST_TOKEN: "own" }),
    ).toMatchObject({ UPSTASH_REDIS_REST_URL: "https://own.invalid", UPSTASH_REDIS_REST_TOKEN: "own" });
    expect(() => readEnv({ ...fromMarketplace, KV_REST_API_URL: undefined })).toThrow();
  });

  it("refuses the in-process change feed on Vercel, where instances do not share memory", () => {
    const local = {
      DATABASE_URL: "postgres://x",
      JWT_SECRET: "0123456789abcdef",
      ANTHROPIC_API_KEY: "sk-ant-x",
      UPSTASH_REDIS_REST_URL: "https://kv.invalid",
      UPSTASH_REDIS_REST_TOKEN: "kv-token",
      CHANGE_FEED: "memory",
    };
    expect(readEnv(local).CHANGE_FEED).toBe("memory");
    expect(() => readEnv({ ...local, VERCEL: "1" })).toThrow(/CHANGE_FEED/);
  });
});
