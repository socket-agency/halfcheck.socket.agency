import { expect, test } from "./fixtures";
import { stamp } from "./helpers";
import { seedProjectInvite } from "./invites";

test("nobody new can be added while outbound email is not set up, and no password can be set for them", async ({
  ownerPage,
}) => {
  const email = `nobody-${stamp()}@example.com`;
  await ownerPage.goto("/acme/mobile-app/members");
  await ownerPage.getByRole("button", { name: "Add member" }).click();
  const dialog = ownerPage.getByRole("dialog");
  await expect(dialog).toContainText("only people who already have an account can be added");
  await expect(dialog.getByLabel(/password/i)).toHaveCount(0);
  await expect(dialog.getByLabel("Name")).toHaveCount(0);

  await dialog.getByLabel("Email").fill(email);
  await dialog.getByRole("button", { name: "Add member" }).click();
  await expect(dialog.getByRole("alert")).toContainText("outbound email is not set up");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(ownerPage.getByRole("main")).not.toContainText(email);
});

test("an invited person sets up their own account from the link and lands on the project board", async ({ browser }) => {
  const suffix = stamp();
  const email = `carol-${suffix}@example.com`;
  const link = await seedProjectInvite({ email, agencySlug: "acme", projectSlug: "mobile-app", role: "client" });

  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(link);
  await expect(page.getByRole("heading", { name: "Join Mobile App at Acme Agency" })).toBeVisible();
  await expect(page.getByRole("main")).toContainText(email);

  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Enter your name" })).toBeVisible();
  await page.getByLabel("Your name").fill(`Carol ${suffix}`);
  await page.getByLabel("Password").fill("short");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Use at least 8 characters" })).toBeVisible();

  await page.getByLabel("Password").fill("carol-own-pass-123");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/acme\/mobile-app$/);
  await expect(page.getByRole("navigation", { name: "Agency" }).getByRole("link", { name: "Dashboard" })).toHaveCount(0);
  await context.close();

  const later = await browser.newContext();
  const used = await later.newPage();
  await used.goto(link);
  await expect(used.getByRole("heading", { name: "This invite link no longer works" })).toBeVisible();
  await used.getByRole("link", { name: "Go to sign in" }).click();
  await used.getByLabel("Email").fill(email);
  await used.getByLabel("Password").fill("carol-own-pass-123");
  await used.getByRole("button", { name: /sign in/i }).click();
  await expect(used).toHaveURL(/\/acme\/mobile-app$/);
  await later.close();
});

test("an unknown invite link explains itself instead of asking for a sign-in", async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("/invite/not-a-real-link");
  await expect(page).toHaveURL(/\/invite\/not-a-real-link$/);
  await expect(page.getByRole("heading", { name: "This invite link no longer works" })).toBeVisible();
  await context.close();
});

test("an owner sees a pending invite on the members page and cancels it, which kills the link", async ({ ownerPage, browser }) => {
  const email = `pending-${stamp()}@example.com`;
  const link = await seedProjectInvite({ email, agencySlug: "acme", projectSlug: "mobile-app", role: "client" });

  await ownerPage.goto("/acme/mobile-app/members");
  const pending = ownerPage.getByRole("region", { name: "Pending invites" });
  const row = pending.getByRole("listitem").filter({ hasText: email });
  await expect(row).toContainText("Invited as client");
  await expect(row).toContainText("The link expires on");

  await row.getByRole("button", { name: `Cancel invite to ${email}` }).click();
  await row.getByRole("button", { name: "Keep" }).click();
  await expect(row).toBeVisible();

  await row.getByRole("button", { name: `Cancel invite to ${email}` }).click();
  await row.getByRole("button", { name: "Cancel invite", exact: true }).click();
  await expect(ownerPage.getByText(`Invite to ${email} cancelled`)).toBeVisible();
  await expect(ownerPage.getByRole("main")).not.toContainText(email);

  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(link);
  await expect(page.getByRole("heading", { name: "This invite link no longer works" })).toBeVisible();
  await context.close();
});
