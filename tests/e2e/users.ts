/** Seeded accounts the E2E suite logs in as. Must match `src/db/seed.ts`. */
export const E2E_USERS = {
  owner: { email: "admin@socket.agency", password: "admin123" },
  member: { email: "jane@socket.agency", password: "member123" },
  client: { email: "alice@example.com", password: "client123" },
} as const;

export type E2ERole = keyof typeof E2E_USERS;

export const storageStatePath = (role: E2ERole): string => `tests/e2e/.auth/${role}.json`;
