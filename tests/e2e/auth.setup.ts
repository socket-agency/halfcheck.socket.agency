import { mkdirSync } from "node:fs";
import { expect, test as setup } from "@playwright/test";
import { E2E_USERS, storageStatePath, type E2ERole } from "./users";

mkdirSync("tests/e2e/.auth", { recursive: true });

for (const role of Object.keys(E2E_USERS) as E2ERole[]) {
  setup(`log in as ${role}`, async ({ request }) => {
    const { email, password } = E2E_USERS[role];
    const response = await request.post("/api/auth/login", { data: { email, password } });
    expect(response.ok(), `login as ${role} returned ${response.status()}`).toBe(true);
    await request.storageState({ path: storageStatePath(role) });
  });
}
