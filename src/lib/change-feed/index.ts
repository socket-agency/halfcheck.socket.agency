import { env } from "@/lib/env";
import { createMemoryFeed } from "./memory";
import { createRedisFeed } from "./redis";
import type { ChangeFeed } from "./types";

export type { Change, ChangeFeed, ChangeKind } from "./types";

const sharedByAllRoutes = globalThis as typeof globalThis & { halfcheckMemoryFeed?: ChangeFeed };

export const changeFeed: ChangeFeed =
  env.CHANGE_FEED === "memory"
    ? (sharedByAllRoutes.halfcheckMemoryFeed ??= createMemoryFeed())
    : createRedisFeed({ url: env.UPSTASH_REDIS_REST_URL, token: env.UPSTASH_REDIS_REST_TOKEN });
