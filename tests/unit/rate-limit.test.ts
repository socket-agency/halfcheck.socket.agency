import { describe, expect, it, vi } from "vitest";

vi.mock("@upstash/redis", () => ({ Redis: class {} }));
vi.mock("@upstash/ratelimit", () => {
  class Ratelimit {
    static slidingWindow = (tokens: number, window: string) => ({ tokens, window });
    constructor(public config: unknown) {}
  }
  return { Ratelimit };
});

type Configured = { config: { limiter: { tokens: number; window: string }; prefix: string } };
const limits = (await vi.importActual("@/lib/rate-limit")) as Record<string, Configured>;
const allowance = (name: string) => limits[name].config.limiter;

describe("rate limits", () => {
  it("allows 5 sign-in attempts a minute per email and 20 chat requests a minute per user", () => {
    expect(allowance("loginLimiter")).toEqual({ tokens: 5, window: "1 m" });
    expect(allowance("chatLimiter")).toEqual({ tokens: 20, window: "1 m" });
  });

  it("allows 20 invites an hour per sender, 3 a day per sender and mailbox, and 10 a day per mailbox overall", () => {
    expect(allowance("inviteSenderLimiter")).toEqual({ tokens: 20, window: "1 h" });
    expect(allowance("inviteRecipientLimiter")).toEqual({ tokens: 3, window: "1 d" });
    expect(allowance("inviteAddressLimiter")).toEqual({ tokens: 10, window: "1 d" });
  });

  it("keeps every limiter's counters apart", () => {
    const prefixes = Object.values(limits).map((limiter) => limiter.config.prefix);
    expect(prefixes).toHaveLength(5);
    expect(new Set(prefixes).size).toBe(5);
  });
});
