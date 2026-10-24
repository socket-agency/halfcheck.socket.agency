import { test as base, type Page } from "@playwright/test";
import { storageStatePath } from "./users";

type RolePages = {
  ownerPage: Page;
  memberPage: Page;
  clientPage: Page;
};

/** Playwright `test` extended with a logged-in page per seeded role. */
export const test = base.extend<RolePages>({
  ownerPage: async ({ browser }, provide) => {
    const context = await browser.newContext({ storageState: storageStatePath("owner") });
    await provide(await context.newPage());
    await context.close();
  },
  memberPage: async ({ browser }, provide) => {
    const context = await browser.newContext({ storageState: storageStatePath("member") });
    await provide(await context.newPage());
    await context.close();
  },
  clientPage: async ({ browser }, provide) => {
    const context = await browser.newContext({ storageState: storageStatePath("client") });
    await provide(await context.newPage());
    await context.close();
  },
});

export { expect } from "@playwright/test";
