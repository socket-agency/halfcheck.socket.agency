import { expect, test } from "./fixtures";

test("the owner lands on the last agency visited and can switch between agencies", async ({ ownerPage }) => {
  await ownerPage.goto("/acme");
  await expect(ownerPage.getByRole("heading", { level: 1 })).toHaveText("Acme Agency");
  await expect(ownerPage.getByRole("heading", { name: "Projects" })).toBeVisible();
  await expect(ownerPage.getByRole("link", { name: /Website Redesign/ }).first()).toBeVisible();

  await ownerPage.getByRole("button", { name: /Current agency: Acme Agency/ }).click();
  await ownerPage.getByRole("menuitem", { name: "Pixel Studio" }).click();
  await expect(ownerPage).toHaveURL(/\/pixel-studio$/);
  await expect(ownerPage.getByRole("heading", { level: 1 })).toHaveText("Pixel Studio");

  await expect
    .poll(async () => {
      await ownerPage.goto("/");
      return new URL(ownerPage.url()).pathname;
    })
    .toBe("/pixel-studio");
});

test("a member sees the dashboard and task list but no owner-only pages", async ({ memberPage }) => {
  await memberPage.goto("/acme");
  const nav = memberPage.getByRole("navigation", { name: "Agency" });
  await expect(nav.getByRole("link", { name: "Dashboard" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "All tasks" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Members" })).toHaveCount(0);
  await expect(nav.getByRole("button", { name: "New project" })).toHaveCount(0);

  await memberPage.goto("/acme/members");
  await expect(memberPage.getByRole("heading", { name: "Not available to you" })).toBeVisible();
});

test("the task list filters and sorts through the URL", async ({ memberPage }) => {
  await memberPage.goto("/acme/all-tasks?priority=high&sort=dueDate&order=desc");
  await expect(memberPage.getByRole("heading", { name: "All tasks" })).toBeVisible();
  const rows = memberPage.locator("tbody tr");
  await expect(rows.first()).toBeVisible();
  for (const row of await rows.all()) await expect(row).toContainText("High");

  await memberPage.getByRole("columnheader", { name: /^Due/ }).getByRole("button").click();
  await expect(memberPage).not.toHaveURL(/order=desc/);

  await memberPage.getByRole("group", { name: "Filter tasks" }).getByRole("button", { name: /^Priority/ }).click();
  await memberPage.getByRole("menuitemcheckbox", { name: "Urgent" }).click();
  await expect(memberPage).toHaveURL(/priority=high(%2C|,)urgent/);
  await memberPage.keyboard.press("Escape");

  await memberPage.getByRole("button", { name: "Clear" }).click();
  await expect(memberPage).not.toHaveURL(/priority=/);
});

test("a hidden sidebar stays hidden after a reload and still leads to every page", async ({ ownerPage }) => {
  await ownerPage.goto("/acme");
  await ownerPage.getByRole("button", { name: "Hide sidebar" }).click();
  const show = ownerPage.getByRole("button", { name: "Show sidebar" });
  await expect(show).toBeFocused();
  await expect(ownerPage.getByRole("button", { name: /Current agency/ })).toHaveCount(0);

  await ownerPage.reload();
  await expect(show).toBeVisible();
  await ownerPage.getByRole("navigation", { name: "Agency" }).getByRole("link", { name: "All tasks" }).click();
  await expect(ownerPage).toHaveURL(/\/acme\/all-tasks$/);
  await expect(show).toBeVisible();

  await show.click();
  await expect(ownerPage.getByRole("button", { name: "Hide sidebar" })).toBeFocused();
  await expect(ownerPage.getByRole("button", { name: /Current agency/ })).toBeVisible();
});
