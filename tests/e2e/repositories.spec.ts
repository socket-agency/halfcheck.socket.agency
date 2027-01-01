import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { stamp } from "./helpers";

const PHONE = { width: 390, height: 844 };
const SETTINGS = "/acme/mobile-app/settings";

const section = (page: Page) => page.getByRole("region", { name: "Repositories" });

const overflowsSideways = (page: Page) =>
  page.evaluate(() => [...document.querySelectorAll("html, main")].some((element) => element.scrollWidth > element.clientWidth));

async function addRepository(page: Page, name: string, remote = "") {
  await section(page).getByRole("button", { name: /^Add (a|the first) repository$/ }).click();
  await section(page).getByLabel("Repository name", { exact: true }).fill(name);
  await section(page).getByLabel("Git remote (optional)").fill(remote);
  await section(page).getByRole("button", { name: "Add repository" }).click();
}

test("the owner adds, corrects and removes a repository in the project settings", async ({ ownerPage }) => {
  const name = `Backend ${stamp()}`;
  const remote = `github.com/acme/${stamp()}`;
  await ownerPage.goto(SETTINGS);

  await addRepository(ownerPage, name, "/Users/me/code/backend");
  const remoteInput = section(ownerPage).getByLabel("Git remote (optional)");
  await expect(section(ownerPage).getByRole("alert")).toContainText("That is not a git remote");
  await expect(remoteInput).toBeFocused();
  await remoteInput.fill(`git@${remote.replace("/", ":")}.git`);
  await section(ownerPage).getByRole("button", { name: "Add repository" }).click();
  const row = section(ownerPage).getByRole("listitem").filter({ hasText: name });
  await expect(row).toContainText(remote);
  await expect(section(ownerPage).getByRole("button", { name: "Add a repository" })).toBeFocused();

  await addRepository(ownerPage, name.toUpperCase());
  await expect(section(ownerPage).getByRole("alert")).toHaveText("This project already has a repository with this name");
  await expect(section(ownerPage).getByLabel("Repository name", { exact: true })).toBeFocused();
  await ownerPage.keyboard.press("Escape");

  await row.getByRole("button", { name: `Edit ${name}` }).click();
  await section(ownerPage).getByLabel("Repository name", { exact: true }).fill(`${name} API`);
  await section(ownerPage).getByRole("button", { name: "Save", exact: true }).click();
  await expect(row).toContainText(`${name} API`);
  await expect(row).toContainText(remote);

  await ownerPage.setViewportSize(PHONE);
  expect(await overflowsSideways(ownerPage)).toBe(false);

  await row.getByRole("button", { name: `Remove ${name} API` }).click();
  await expect(row).toContainText("It has no tasks.");
  await row.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(row).toHaveCount(0);
});
