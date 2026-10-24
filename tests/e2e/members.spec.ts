import { expect, test } from "./fixtures";
import { stamp } from "./helpers";
import { FIXTURE_USERS } from "@/db/fixtures";

test("the owner creates a client account on a project and that client lands on its board", async ({ ownerPage, browser }) => {
  const suffix = stamp();
  const email = `carol-${suffix}@example.com`;
  await ownerPage.goto("/acme/mobile-app/members");
  await ownerPage.getByRole("button", { name: "Add member" }).click();
  const dialog = ownerPage.getByRole("dialog");
  await dialog.getByLabel("Email").fill(email);
  await dialog.getByRole("button", { name: "They don't have an account yet" }).click();
  await dialog.getByLabel("Name").fill(`Carol ${suffix}`);
  await dialog.getByLabel("Initial password").fill("carol-pass-123");
  await dialog.getByRole("button", { name: "Create account and add" }).click();
  await expect(ownerPage.getByText(`Carol ${suffix}`)).toBeVisible();

  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("carol-pass-123");
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(page).toHaveURL(/\/acme\/mobile-app$/);
  await expect(page.getByRole("navigation", { name: "Agency" }).getByRole("link", { name: "Dashboard" })).toHaveCount(0);
  await context.close();
});

test("the owner adds an existing account to the agency and removes it again", async ({ ownerPage }) => {
  await ownerPage.goto("/acme/members");
  await ownerPage.getByRole("button", { name: "Add member" }).click();
  const dialog = ownerPage.getByRole("dialog");
  await dialog.getByLabel("Email").fill(FIXTURE_USERS.bob.email);
  await dialog.getByRole("button", { name: "Add member" }).click();
  const row = ownerPage.getByRole("listitem").filter({ hasText: FIXTURE_USERS.bob.email });
  await expect(row).toBeVisible();

  await row.getByRole("button", { name: "Remove" }).click();
  await row.getByRole("group").getByRole("button", { name: "Remove" }).click();
  await expect(ownerPage.getByRole("listitem").filter({ hasText: FIXTURE_USERS.bob.email })).toHaveCount(0);
});
