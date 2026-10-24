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

beforeAll(async () => {
  await getSharedDb();
});

beforeEach(async () => {
  const { truncateAll } = await import("./helpers/test-db");
  await truncateAll(await getSharedDb());
});
