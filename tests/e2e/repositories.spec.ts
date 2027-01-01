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

test("the repository menu narrows the board to one repository, to several or to General", async ({ ownerPage }) => {
  const { request } = ownerPage;
  const created = await request.post("/api/acme/mobile-app/repositories", { data: { name: `Android ${stamp()}` } });
  const { repository } = await created.json();
  const title = `Kotlin task ${stamp()}`;
  await request.post("/api/acme/mobile-app/tasks", { data: { title, repositoryId: repository.id } });

  await ownerPage.goto("/acme/mobile-app");
  const card = ownerPage.getByRole("button", { name: new RegExp(`^${title}`) });
  const general = ownerPage.getByRole("button", { name: /^Set up React Native project/ });
  await expect(card).toContainText(repository.name);
  await expect(general).toBeVisible();

  const menu = ownerPage.getByRole("group", { name: "Filter tasks" }).getByRole("button", { name: /^Repository/ });
  await menu.click();
  await ownerPage.getByRole("menuitemcheckbox", { name: repository.name }).click();
  await expect(general).toHaveCount(0);
  await expect(card).not.toContainText(repository.name);

  await ownerPage.getByRole("menuitemcheckbox", { name: "General" }).click();
  await expect(general).toBeVisible();
  await expect(card).toContainText(repository.name);
  await expect(menu).toContainText("2");

  await ownerPage.getByRole("menuitemcheckbox", { name: repository.name }).click();
  await expect(card).toHaveCount(0);
  await expect(ownerPage).toHaveURL(/repositoryId=none$/);

  expect((await request.delete(`/api/acme/mobile-app/repositories/${repository.id}`)).ok()).toBe(true);
});
