import { devices, type Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { stamp } from "./helpers";
import { storageStatePath } from "./users";

const PHONE = { width: 390, height: 844 };
const BOARD = "/acme/website-redesign";
const SETTINGS = "/acme/mobile-app/settings";
const COMFORTABLE_TOUCH_PX = 44;
const UNASKED_WRITE_MS = 1_500;

const section = (page: Page) => page.getByRole("region", { name: "Repositories" });

const overflowsSideways = (page: Page) =>
  page.evaluate(() => [...document.querySelectorAll("html, main")].some((element) => element.scrollWidth > element.clientWidth));

async function addRepository(page: Page, name: string, remote = "") {
  await section(page).getByRole("button", { name: /^Add (a|the first) repository$/ }).click();
  await section(page).getByLabel("Repository name", { exact: true }).fill(name);
  await section(page).getByLabel("Git remote (optional)").fill(remote);
  await section(page).getByRole("button", { name: "Add repository" }).click();
}

test.afterEach(async ({ ownerPage }) => {
  for (const project of ["mobile-app", "website-redesign"]) {
    const url = `/api/acme/${project}/repositories`;
    const { repositories } = await (await ownerPage.request.get(url)).json();
    for (const { id } of repositories) expect((await ownerPage.request.delete(`${url}/${id}`)).ok()).toBe(true);
  }
});

async function createTask(page: Page, title: string) {
  expect((await page.request.post(`/api${BOARD}/tasks`, { data: { title } })).ok()).toBe(true);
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

test("the buttons of a repository are large enough for a finger and fit a phone", async ({ browser, ownerPage }) => {
  const name = `Backend ${"with a long name ".repeat(2)}${stamp()}`;
  expect((await ownerPage.request.post("/api/acme/mobile-app/repositories", { data: { name } })).ok()).toBe(true);
  const context = await browser.newContext({ ...devices["Pixel 7"], viewport: PHONE, storageState: storageStatePath("owner") });
  const page = await context.newPage();
  await page.goto(SETTINGS);
  for (const action of ["Edit", "Remove"]) {
    const button = section(page).getByRole("button", { name: `${action} ${name}` });
    await button.scrollIntoViewIfNeeded();
    await expect(button).toBeInViewport({ ratio: 1 });
    expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(COMFORTABLE_TOUCH_PX);
  }
  expect(await overflowsSideways(page)).toBe(false);
  await context.close();
});

test("the repository menu narrows the board to one repository, to several or to General", async ({ ownerPage }) => {
  const { request } = ownerPage;
  const created = await request.post("/api/acme/mobile-app/repositories", { data: { name: `Android ${stamp()}` } });
  const { repository } = await created.json();
  const title = `Kotlin task ${stamp()}`;
  const generalTitle = `React Native task ${stamp()}`;
  await request.post("/api/acme/mobile-app/tasks", { data: { title: generalTitle } });
  await request.post("/api/acme/mobile-app/tasks", { data: { title, repositoryId: repository.id } });

  await ownerPage.goto("/acme/mobile-app");
  const card = ownerPage.getByRole("button", { name: new RegExp(`^${title}`) });
  const general = ownerPage.getByRole("button", { name: new RegExp(`^${generalTitle}`) });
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
});

const sidebarEntries = (page: Page) =>
  page.getByRole("navigation", { name: "Agency" }).getByRole("group", { name: "Repositories of Website Redesign" });

test("a repository from the settings becomes a slice of the board in the sidebar", async ({ ownerPage, clientPage }) => {
  const name = `iOS ${stamp()}`;
  const assignedTitle = `Moved to a repository ${stamp()}`;
  const unassignedTitle = `Left where it was ${stamp()}`;
  await createTask(ownerPage, assignedTitle);
  await createTask(ownerPage, unassignedTitle);
  await ownerPage.goto(`${BOARD}/settings`);
  await addRepository(ownerPage, name);
  const entry = sidebarEntries(ownerPage).getByRole("link", { name });
  const general = sidebarEntries(ownerPage).getByRole("link", { name: "General" });
  await expect(entry).toBeVisible();
  await expect(general).toBeVisible();

  const nav = ownerPage.getByRole("navigation", { name: "Agency" });
  const project = nav.getByRole("link", { name: "Website Redesign" });
  await project.click();
  const assigned = ownerPage.getByRole("button", { name: new RegExp(`^${assignedTitle}`) });
  const unassigned = ownerPage.getByRole("button", { name: new RegExp(`^${unassignedTitle}`) });
  await assigned.click();
  const dialog = ownerPage.getByRole("dialog");
  await dialog.getByRole("combobox", { name: "Repository" }).click();
  await ownerPage.getByRole("option", { name }).click();
  await expect(dialog).toContainText(`moved this to ${name}`);
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(assigned).toContainText(name);
  await expect(project).toHaveAttribute("aria-current", "page");

  await ownerPage.evaluate(() => document.body.setAttribute("data-same-document", "yes"));
  await entry.click();
  await expect(unassigned).toHaveCount(0);
  await expect(assigned).not.toContainText(name);
  await expect(entry).toHaveAttribute("aria-current", "page");
  await expect(project).not.toHaveAttribute("aria-current", "page");
  await expect(ownerPage.getByRole("heading", { level: 1 })).toHaveText(`Website Redesign/${name}`);
  await expect(ownerPage.locator("body")).toHaveAttribute("data-same-document", "yes");

  const title = `Swift task ${stamp()}`;
  await ownerPage.getByRole("button", { name: "New task", exact: true }).click();
  await ownerPage.getByLabel("Task title").fill(title);
  await ownerPage.getByRole("button", { name: "Create", exact: true }).click();
  await expect(dialog).toContainText(title);
  await expect(ownerPage).toHaveURL(/\/tasks\/[0-9a-f-]{36}\?repositoryId=/);
  await dialog.getByRole("button", { name: "Close" }).click();
  const added = ownerPage.getByRole("button", { name: new RegExp(`^${title}`) });
  await expect(added).toBeVisible();
  await expect(entry).toHaveAttribute("aria-current", "page");

  await general.click();
  await expect(unassigned).toBeVisible();
  await expect(assigned).toHaveCount(0);
  await expect(added).toHaveCount(0);

  await project.click();
  await expect(assigned).toBeVisible();
  await expect(unassigned).toBeVisible();

  await clientPage.goto(BOARD);
  await expect(sidebarEntries(clientPage).getByRole("link", { name })).toBeVisible();
  await expect(sidebarEntries(clientPage).getByRole("link", { name: "General" })).toBeVisible();
  await clientPage.goto(`${BOARD}/settings`);
  await expect(clientPage.getByRole("heading", { name: "Not available to you" })).toBeVisible();
  await expect(section(clientPage)).toHaveCount(0);
});

async function storeRepository(page: Page, name: string): Promise<{ id: string; name: string }> {
  const created = await page.request.post(`/api${BOARD}/repositories`, { data: { name: `${name} ${stamp()}` } });
  expect(created.ok()).toBe(true);
  return (await created.json()).repository;
}

test("a new task does not ask for a repository that was removed while its composer was open", async ({ ownerPage }) => {
  const chosen = await storeRepository(ownerPage, "iOS");
  await storeRepository(ownerPage, "Web");
  await ownerPage.goto(`${BOARD}?repositoryId=${chosen.id}`);
  await ownerPage.getByRole("button", { name: "New task", exact: true }).click();
  await ownerPage.getByLabel("Task title").fill(`Composed ${stamp()}`);
  const picker = ownerPage.getByRole("dialog").getByRole("combobox", { name: "Repository" });
  await expect(picker).toContainText(chosen.name);

  expect((await ownerPage.request.delete(`/api${BOARD}/repositories/${chosen.id}`)).ok()).toBe(true);
  await expect(picker).toContainText("General");
  await ownerPage.getByRole("button", { name: "Create", exact: true }).click();
  await expect(ownerPage).toHaveURL(/\/tasks\/[0-9a-f-]{36}\?/);
  await expect(picker).toContainText("General");
  expect((await ownerPage.request.delete(`/api${new URL(ownerPage.url()).pathname}`)).ok()).toBe(true);
});

test("an open task whose repository is removed goes to General, not back to the repository that it had before", async ({ ownerPage }) => {
  const earlier = await storeRepository(ownerPage, "iOS");
  const removed = await storeRepository(ownerPage, "Web");
  const created = await ownerPage.request.post(`/api${BOARD}/tasks`, { data: { title: `Left alone ${stamp()}`, repositoryId: earlier.id } });
  const { task } = await created.json();
  const taskUrl = `/api${BOARD}/tasks/${task.id}`;
  await ownerPage.goto(`${BOARD}/tasks/${task.id}`);
  const dialog = ownerPage.getByRole("dialog");
  const picker = dialog.getByRole("combobox", { name: "Repository" });
  await picker.click();
  await ownerPage.getByRole("option", { name: removed.name }).click();
  await expect(dialog).toContainText(`to ${removed.name}`);

  const writes: string[] = [];
  ownerPage.on("request", (request) => {
    if (request.method() === "PATCH") writes.push(request.postData() ?? "");
  });
  let answer = () => {};
  const released = new Promise<void>((resolve) => (answer = resolve));
  await ownerPage.route(
    (url) => url.pathname.startsWith(`/api${BOARD}/tasks`),
    async (route) => {
      if (route.request().method() === "GET") await released;
      await route.continue();
    },
  );
  expect((await ownerPage.request.delete(`/api${BOARD}/repositories/${removed.id}`)).ok()).toBe(true);
  await expect(picker).not.toContainText(removed.name);
  await ownerPage.waitForTimeout(UNASKED_WRITE_MS);
  answer();
  expect(writes).toEqual([]);
  await expect(picker).toContainText("General");
  expect((await ownerPage.request.delete(taskUrl)).ok()).toBe(true);
});

test("choosing a repository in the phone navigation closes it and shows the slice", async ({ ownerPage }) => {
  const name = `Phone ${"long name ".repeat(4)}${stamp()}`;
  await ownerPage.request.post(`/api${BOARD}/repositories`, { data: { name } });
  await ownerPage.setViewportSize(PHONE);
  await ownerPage.goto(BOARD);
  await ownerPage.getByRole("button", { name: "Open navigation" }).click();
  const entry = sidebarEntries(ownerPage).getByRole("link", { name });
  expect(await sidebarEntries(ownerPage).evaluate((group) => group.scrollWidth > group.clientWidth)).toBe(false);
  await entry.click();
  await expect(ownerPage.getByRole("dialog", { name: "Navigation" })).toHaveCount(0);
  await expect(ownerPage.getByRole("heading", { level: 1 })).toContainText(name);
  expect(await overflowsSideways(ownerPage)).toBe(false);
});
