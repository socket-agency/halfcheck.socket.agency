import { beforeAll, beforeEach, vi } from "vitest";
import type { TestDb } from "./helpers/test-db";

// One in-process PGlite database per test file (vitest isolates modules per
// file). Production code keeps its import-time Neon client; tests swap the
// module instead of adding a driver switch to `src/`.
let sharedDb: TestDb | undefined;

async function getSharedDb(): Promise<TestDb> {
  if (!sharedDb) {
    const { createTestDb } = await import("./helpers/test-db");
    sharedDb = (await createTestDb()).db;
  }
  return sharedDb;
}

vi.mock("@/db", async () => ({ db: await getSharedDb() }));

// External services: never reached from tests. Individual tests can assert on
// or override these mocks via `vi.mocked(...)`.
vi.mock("@vercel/blob", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@vercel/blob")>()),
  put: vi.fn(),
  del: vi.fn(async () => undefined),
  head: vi.fn(),
  get: vi.fn(),
}));

vi.mock("@/lib/rate-limit", () => {
  const allow = () => ({ limit: vi.fn(async () => ({ success: true, limit: 100, remaining: 99, reset: 0 })) });
  return {
    chatLimiter: allow(),
    loginLimiter: allow(),
    inviteSenderLimiter: allow(),
    inviteRecipientLimiter: allow(),
    inviteAddressLimiter: allow(),
  };
});

vi.mock("@/lib/change-feed", async () => {
  const { createMemoryFeed } = await import("@/lib/change-feed/memory");
  const feed = createMemoryFeed();
  return { changeFeed: { publish: vi.fn(feed.publish), subscribe: vi.fn(feed.subscribe) } };
});

vi.mock("@/lib/mail", () => ({
  isMailConfigured: vi.fn(() => false),
  sendMail: vi.fn(async () => undefined),
  inviteLinkOrigin: vi.fn(() => "https://app.test"),
}));

beforeAll(async () => {
  await getSharedDb();
});

beforeEach(async () => {
  const { truncateAll } = await import("./helpers/test-db");
  await truncateAll(await getSharedDb());
  vi.clearAllMocks();
});
