import { FIXTURE_USERS } from "@/db/fixtures";

/** Seeded accounts the E2E suite logs in as, one per role under test. */
export const E2E_USERS = {
  owner: FIXTURE_USERS.owner,
  member: FIXTURE_USERS.member,
  client: FIXTURE_USERS.alice,
} as const;

export type E2ERole = keyof typeof E2E_USERS;

export const storageStatePath = (role: E2ERole): string => `tests/e2e/.auth/${role}.json`;
