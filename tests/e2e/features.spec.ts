import { devices, type Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { stamp } from "./helpers";
import { storageStatePath } from "./users";

const PHONE = { width: 390, height: 844 };
const PROJECT = "/acme/mobile-app";
const SETTINGS = `${PROJECT}/settings`;
const REFRESH_SETTLED_MS = 6_000;
const COMFORTABLE_TOUCH_PX = 44;
const UNASKED_WRITE_MS = 1_500;

const section = (page: Page) => page.getByRole("region", { name: "Features" });
const nameInput = (page: Page) => section(page).getByLabel("Feature name");

const overflowsSideways = (page: Page) =>
  page.evaluate(() => [...document.querySelectorAll("html, main")].some((element) => element.scrollWidth > element.clientWidth));

async function addFeature(page: Page, name: string) {
  await section(page).getByRole("button", { name: /^Add (a|the first) feature$/ }).click();
  await nameInput(page).fill(name);
  await section(page).getByRole("button", { name: "Add feature" }).click();
}

const addedTaskUrls: string[] = [];

test.afterEach(async ({ ownerPage }) => {
  for (const url of addedTaskUrls.splice(0)) expect((await ownerPage.request.delete(url)).ok()).toBe(true);
  for (const project of ["mobile-app", "website-redesign"]) {
    const url = `/api/acme/${project}/features`;
    const { features } = await (await ownerPage.request.get(url)).json();
    for (const { id } of features) expect((await ownerPage.request.delete(`${url}/${id}`)).ok()).toBe(true);
  }
});

async function storeFeature(page: Page, name: string, project = PROJECT): Promise<{ id: string; name: string }> {
  const created = await page.request.post(`/api${project}/features`, { data: { name } });
  expect(created.ok()).toBe(true);
  return (await created.json()).feature;
}

async function storeTask(page: Page, data: { title: string; featureId?: string }, project = PROJECT): Promise<{ id: string }> {
  const created = await page.request.post(`/api${project}/tasks`, { data });
  expect(created.ok()).toBe(true);
  const { task } = await created.json();
  addedTaskUrls.push(`/api${project}/tasks/${task.id}`);
  return task;
}

async function finishFeature(page: Page, featureId: string) {
  expect((await page.request.patch(`/api${PROJECT}/features/${featureId}`, { data: { finished: true } })).ok()).toBe(true);
}

const card = (page: Page, title: string) => page.getByRole("button", { name: new RegExp(`^${title}`) });

test("the owner adds, renames, finishes, reopens and removes a feature in the project settings", async ({ ownerPage }) => {
  const name = `Checkout ${stamp()}`;
  const later = `Onboarding ${stamp()}`;
  const rows = section(ownerPage).getByRole("listitem");
  const row = rows.filter({ hasText: name });
  await ownerPage.goto(SETTINGS);

  await addFeature(ownerPage, "No feature");
  await expect(section(ownerPage).getByRole("alert")).toContainText("choose another name");
  await expect(nameInput(ownerPage)).toBeFocused();
  await nameInput(ownerPage).fill(name);
  await section(ownerPage).getByRole("button", { name: "Add feature" }).click();
  await expect(row).toBeVisible();
  await expect(section(ownerPage).getByRole("button", { name: "Add a feature" })).toBeFocused();

  await addFeature(ownerPage, name.toUpperCase());
  await expect(section(ownerPage).getByRole("alert")).toHaveText("This project already has a feature with this name");
  await nameInput(ownerPage).fill(later);
  await section(ownerPage).getByRole("button", { name: "Add feature" }).click();
  await expect(rows).toContainText([name, later]);

  await row.getByRole("button", { name: `Rename ${name}` }).click();
  await nameInput(ownerPage).fill(`${name} flow`);
  await section(ownerPage).getByRole("button", { name: "Save", exact: true }).click();
  await expect(row).toContainText(`${name} flow`);
  await expect(row.getByRole("button", { name: `Rename ${name} flow` })).toBeFocused();

  await row.getByRole("button", { name: `Mark finished: ${name} flow` }).click();
  await expect(rows).toContainText([later, `${name} flow`]);
  await expect(row.getByText("Finished", { exact: true })).toBeVisible();
  const reopen = row.getByRole("button", { name: `Reopen: ${name} flow` });
  await expect(reopen).toBeFocused();

  await ownerPage.setViewportSize(PHONE);
  expect(await overflowsSideways(ownerPage)).toBe(false);

  await ownerPage.reload();
  await expect(rows).toContainText([later, `${name} flow`]);
  await reopen.click();
  await expect(rows).toContainText([`${name} flow`, later]);
  await expect(row.getByText("Finished", { exact: true })).toHaveCount(0);

  await row.getByRole("button", { name: `Remove ${name} flow` }).click();
  await expect(row).toContainText("It has no tasks.");
  await row.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(rows).toHaveCount(1);
  await expect(section(ownerPage).getByRole("button", { name: "Add a feature" })).toBeFocused();
});

test("finishing and reopening a feature keep the text in an open form, and the place of the person who types it", async ({ ownerPage }) => {
  const finishing = await storeFeature(ownerPage, `Checkout ${stamp()}`);
  const renaming = await storeFeature(ownerPage, `Onboarding ${stamp()}`);
  await storeFeature(ownerPage, `Search ${stamp()}`);
  await ownerPage.goto(SETTINGS);
  const finish = section(ownerPage).getByRole("button", { name: `Mark finished: ${finishing.name}` });
  const reopen = section(ownerPage).getByRole("button", { name: `Reopen: ${finishing.name}` });

  await section(ownerPage).getByRole("button", { name: `Rename ${renaming.name}` }).click();
  await nameInput(ownerPage).fill("Half a new name");
  await finish.click();
  await expect(reopen).toBeFocused();
  await expect(nameInput(ownerPage)).toHaveValue("Half a new name");

  let answer = () => {};
  const released = new Promise<void>((resolve) => (answer = resolve));
  await ownerPage.route(`**/api${PROJECT}/features/${finishing.id}`, async (route) => {
    await released;
    await route.continue();
  });
  await reopen.click();
  await nameInput(ownerPage).focus();
  await ownerPage.keyboard.press("End");
  await ownerPage.keyboard.type(" and more");
  answer();
  await expect(finish).toBeVisible();
  await expect(nameInput(ownerPage)).toHaveValue("Half a new name and more");
  await expect(nameInput(ownerPage)).toBeFocused();
  await ownerPage.keyboard.press("Escape");

  await section(ownerPage).getByRole("button", { name: "Add a feature" }).click();
  await nameInput(ownerPage).fill("Half a feature");
  await finish.click();
  await expect(reopen).toBeVisible();
  await expect(nameInput(ownerPage)).toHaveValue("Half a feature");
});

test("the features list shows a change at once and keeps it when the page data arrives", async ({ ownerPage }) => {
  const name = `At once ${stamp()}`;
  await ownerPage.goto(SETTINGS);
  const held: (() => void)[] = [];
  let holding = true;
  await ownerPage.route(
    (url) => url.pathname === SETTINGS || url.pathname === "/api/acme/workspace",
    async (route) => {
      if (holding) await new Promise<void>((release) => held.push(release));
      await route.continue();
    },
  );
  const rows = section(ownerPage).getByRole("listitem");

  await addFeature(ownerPage, name);
  await expect(rows).toContainText([name]);
  await expect.poll(() => held.length).toBeGreaterThan(0);
  await rows.getByRole("button", { name: `Mark finished: ${name}` }).click();
  await expect(rows.getByText("Finished", { exact: true })).toBeVisible();

  holding = false;
  for (const release of held) release();
  await ownerPage.waitForTimeout(REFRESH_SETTLED_MS);
  await expect(rows).toContainText([name]);
  await expect(rows.getByText("Finished", { exact: true })).toBeVisible();

  await ownerPage.getByRole("navigation", { name: "Agency" }).getByRole("link", { name: "Mobile App" }).click();
  await expect(ownerPage.getByRole("button", { name: "New task", exact: true })).toBeVisible();
  await ownerPage.goBack();
  await expect(rows.getByText("Finished", { exact: true })).toBeVisible();
});

test("the keyboard keeps its place when a feature cannot be finished or reopened", async ({ ownerPage }) => {
  const feature = await storeFeature(ownerPage, `Checkout ${stamp()}`);
  await ownerPage.route(`**/api${PROJECT}/features/${feature.id}`, (route) =>
    route.fulfill({ status: 500, json: { error: "The server is having a bad day" } }),
  );
  for (const action of ["Mark finished", "Reopen"]) {
    await ownerPage.goto(SETTINGS);
    const button = section(ownerPage).getByRole("button", { name: `${action}: ${feature.name}` });
    await button.focus();
    await ownerPage.keyboard.press("Enter");
    await expect(ownerPage.getByText("The server is having a bad day")).toBeVisible();
    await expect(button).toBeEnabled();
    await expect(button).toBeFocused();
    await finishFeature(ownerPage, feature.id);
  }
});

test("a feature that someone else adds appears in the open settings after the owner's next change", async ({ ownerPage }) => {
  const [own, other] = [`Own ${stamp()}`, `Other ${stamp()}`];
  await ownerPage.goto(SETTINGS);
  await ownerPage.request.post(`/api${PROJECT}/features`, { data: { name: other } });
  await addFeature(ownerPage, own);
  await expect(section(ownerPage).getByRole("listitem")).toContainText([other, own]);
});

test("the buttons of a feature are large enough for a finger and fit a phone", async ({ browser, ownerPage }) => {
  const feature = await storeFeature(ownerPage, `Checkout ${"with a long name ".repeat(2)}${stamp()}`);
  const context = await browser.newContext({ ...devices["Pixel 7"], viewport: PHONE, storageState: storageStatePath("owner") });
  const page = await context.newPage();
  await page.goto(SETTINGS);
  for (const name of [`Mark finished: ${feature.name}`, `Rename ${feature.name}`, `Remove ${feature.name}`]) {
    const button = section(page).getByRole("button", { name });
    await button.scrollIntoViewIfNeeded();
    await expect(button).toBeInViewport({ ratio: 1 });
    expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(COMFORTABLE_TOUCH_PX);
  }
  expect(await overflowsSideways(page)).toBe(false);
  await context.close();
});

test("a client does not reach the features of the project settings", async ({ clientPage }) => {
  await clientPage.goto("/acme/website-redesign/settings");
  await expect(clientPage.getByRole("heading", { name: "Not available to you" })).toBeVisible();
  await expect(section(clientPage)).toHaveCount(0);
});

test("the feature of a task is chosen in the open task, where a finished feature is shown but not offered", async ({ ownerPage }) => {
  const finished = await storeFeature(ownerPage, `Old login ${stamp()}`);
  const open = await storeFeature(ownerPage, `Checkout ${stamp()}`);
  const task = await storeTask(ownerPage, { title: `Grouped ${stamp()}`, featureId: finished.id });
  await finishFeature(ownerPage, finished.id);

  await ownerPage.goto(`${PROJECT}/tasks/${task.id}`);
  const dialog = ownerPage.getByRole("dialog");
  const picker = dialog.getByRole("combobox", { name: "Feature" });
  await expect(picker).toContainText(`${finished.name} (finished)`);

  await picker.click();
  await expect(ownerPage.getByRole("option")).toHaveText(["No feature", open.name, "New feature..."]);
  await ownerPage.getByRole("option", { name: open.name }).click();
  await expect(picker).toContainText(open.name);
  await expect(dialog).toContainText(`changed the feature from ${finished.name} to ${open.name}`);

  await picker.click();
  await ownerPage.getByRole("option", { name: "No feature" }).click();
  await expect(dialog).toContainText(`changed the feature from ${open.name} to No feature`);
  await ownerPage.reload();
  await expect(picker).toContainText("No feature");
});

test("a new task gets the feature that was chosen in the composer", async ({ ownerPage }) => {
  const finished = await storeFeature(ownerPage, `Old search ${stamp()}`);
  const open = await storeFeature(ownerPage, `Search ${stamp()}`);
  await finishFeature(ownerPage, finished.id);
  await ownerPage.goto(PROJECT);
  await ownerPage.getByRole("button", { name: "New task", exact: true }).click();
  await ownerPage.getByLabel("Task title").fill(`Composed ${stamp()}`);
  await ownerPage.getByRole("combobox", { name: "Feature" }).click();
  await expect(ownerPage.getByRole("option")).toHaveText(["No feature", open.name, "New feature..."]);
  await ownerPage.getByRole("option", { name: open.name }).click();
  await ownerPage.getByRole("button", { name: "Create", exact: true }).click();
  await expect(ownerPage).toHaveURL(/\/tasks\/[0-9a-f-]{36}$/);
  addedTaskUrls.push(`/api${new URL(ownerPage.url()).pathname}`);
  await expect(ownerPage.getByRole("dialog").getByRole("combobox", { name: "Feature" })).toContainText(open.name);
});

for (const ending of ["deleted", "finished"] as const) {
  test(`a new task does not ask for a feature that was ${ending} while its composer was open`, async ({ ownerPage }) => {
    const chosen = await storeFeature(ownerPage, `Checkout ${stamp()}`);
    await storeFeature(ownerPage, `Search ${stamp()}`);
    await ownerPage.goto(`${PROJECT}?featureId=${chosen.id}`);
    await ownerPage.getByRole("button", { name: "New task", exact: true }).click();
    await ownerPage.getByLabel("Task title").fill(`Composed ${stamp()}`);
    const picker = ownerPage.getByRole("dialog").getByRole("combobox", { name: "Feature" });
    await expect(picker).toContainText(chosen.name);

    if (ending === "finished") await finishFeature(ownerPage, chosen.id);
    else expect((await ownerPage.request.delete(`/api${PROJECT}/features/${chosen.id}`)).ok()).toBe(true);
    await expect(picker).toContainText("No feature");

    await ownerPage.getByRole("button", { name: "Create", exact: true }).click();
    await expect(ownerPage).toHaveURL(/\/tasks\/[0-9a-f-]{36}\?/);
    addedTaskUrls.push(`/api${new URL(ownerPage.url()).pathname}`);
    await expect(picker).toContainText("No feature");
  });
}

test("a client chooses the feature of their own task", async ({ ownerPage, clientPage }) => {
  const board = "/acme/website-redesign";
  const feature = await storeFeature(ownerPage, `Launch ${stamp()}`, board);
  const task = await storeTask(clientPage, { title: `From the client ${stamp()}` }, board);
  await clientPage.goto(`${board}/tasks/${task.id}`);
  const dialog = clientPage.getByRole("dialog");
  await dialog.getByRole("combobox", { name: "Feature" }).click();
  await clientPage.getByRole("option", { name: feature.name }).click();
  await expect(dialog).toContainText(`changed the feature from No feature to ${feature.name}`);
});

test("an open task keeps its feature when the feature is finished after it was chosen there", async ({ ownerPage }) => {
  const feature = await storeFeature(ownerPage, `Checkout ${stamp()}`);
  await storeFeature(ownerPage, `Search ${stamp()}`);
  const task = await storeTask(ownerPage, { title: `Kept ${stamp()}` });
  await ownerPage.goto(`${PROJECT}/tasks/${task.id}`);
  const dialog = ownerPage.getByRole("dialog");
  const picker = dialog.getByRole("combobox", { name: "Feature" });
  await picker.click();
  await ownerPage.getByRole("option", { name: feature.name }).click();
  await expect(dialog).toContainText(`changed the feature from No feature to ${feature.name}`);

  const writes: string[] = [];
  ownerPage.on("request", (request) => {
    if (request.method() === "PATCH") writes.push(request.postData() ?? "");
  });
  await finishFeature(ownerPage, feature.id);
  await expect(picker).toContainText(`${feature.name} (finished)`);
  await ownerPage.waitForTimeout(UNASKED_WRITE_MS);
  expect(writes).toEqual([]);
  await expect(picker).toContainText(`${feature.name} (finished)`);
});

test("a project without features has no feature picker for a person who cannot add one", async ({ ownerPage, memberPage }) => {
  const task = await storeTask(ownerPage, { title: `Plain ${stamp()}` });
  await memberPage.goto(`${PROJECT}/tasks/${task.id}`);
  await expect(memberPage.getByRole("dialog").getByRole("combobox", { name: "Status" })).toBeVisible();
  await expect(memberPage.getByRole("combobox", { name: "Feature" })).toHaveCount(0);
});

test("a project whose features are all finished shows such a person the feature picker only on a task that has one", async ({ ownerPage, memberPage }) => {
  const finished = await storeFeature(ownerPage, `Old login ${stamp()}`);
  const grouped = await storeTask(ownerPage, { title: `Grouped ${stamp()}`, featureId: finished.id });
  const plain = await storeTask(ownerPage, { title: `Plain ${stamp()}` });
  await finishFeature(ownerPage, finished.id);
  const dialog = memberPage.getByRole("dialog");
  const picker = dialog.getByRole("combobox", { name: "Feature" });

  await memberPage.goto(`${PROJECT}/tasks/${grouped.id}`);
  await expect(picker).toContainText(`${finished.name} (finished)`);

  await memberPage.goto(`${PROJECT}/tasks/${plain.id}`);
  await expect(dialog.getByRole("combobox", { name: "Status" })).toBeVisible();
  await expect(picker).toHaveCount(0);

  await memberPage.goto(PROJECT);
  await memberPage.getByRole("button", { name: "New task", exact: true }).click();
  await expect(dialog.getByRole("combobox", { name: "Priority" })).toBeVisible();
  await expect(picker).toHaveCount(0);
});

test("a card on the board and a row of All tasks name the feature of the task", async ({ ownerPage }) => {
  const feature = await storeFeature(ownerPage, `Checkout ${stamp()}`);
  const title = `Tagged ${stamp()}`;
  const plainTitle = `Ungrouped ${stamp()}`;
  await storeTask(ownerPage, { title, featureId: feature.id });
  await storeTask(ownerPage, { title: plainTitle });

  await ownerPage.goto(PROJECT);
  await expect(card(ownerPage, title)).toContainText(feature.name);
  await expect(card(ownerPage, plainTitle)).not.toContainText("No feature");

  await ownerPage.goto("/acme/all-tasks");
  await expect(ownerPage.getByRole("row").filter({ hasText: title })).toContainText(feature.name);
  await ownerPage.setViewportSize(PHONE);
  await expect(ownerPage.getByRole("list", { name: "Tasks" }).getByRole("listitem").filter({ hasText: title })).toContainText(feature.name);
  expect(await overflowsSideways(ownerPage)).toBe(false);
});

test("the feature menu narrows the board to one feature, to several or to No feature", async ({ ownerPage }) => {
  const finished = await storeFeature(ownerPage, `Old login ${stamp()}`);
  const open = await storeFeature(ownerPage, `Checkout ${stamp()}`);
  const oldTitle = `Old work ${stamp()}`;
  const openTitle = `Open work ${stamp()}`;
  const plainTitle = `Ungrouped work ${stamp()}`;
  await storeTask(ownerPage, { title: oldTitle, featureId: finished.id });
  await storeTask(ownerPage, { title: openTitle, featureId: open.id });
  await storeTask(ownerPage, { title: plainTitle });
  await finishFeature(ownerPage, finished.id);

  await ownerPage.goto(PROJECT);
  await expect(card(ownerPage, plainTitle)).toBeVisible();
  const menu = ownerPage.getByRole("group", { name: "Filter tasks" }).getByRole("button", { name: /^Feature/ });
  await menu.click();
  const entries = ownerPage.getByRole("menuitemcheckbox");
  await expect(entries).toHaveText([open.name, `${finished.name} (finished)`, "No feature"]);
  await entries.filter({ hasText: open.name }).click();
  await expect(card(ownerPage, openTitle)).toBeVisible();
  await expect(card(ownerPage, plainTitle)).toHaveCount(0);
  await expect(card(ownerPage, oldTitle)).toHaveCount(0);

  await entries.filter({ hasText: finished.name }).click();
  await expect(card(ownerPage, oldTitle)).toBeVisible();
  await expect(menu).toContainText("2");

  await entries.filter({ hasText: open.name }).click();
  await entries.filter({ hasText: finished.name }).click();
  await entries.filter({ hasText: "No feature" }).click();
  await expect(card(ownerPage, plainTitle)).toBeVisible();
  await expect(card(ownerPage, openTitle)).toHaveCount(0);
  await expect(ownerPage).toHaveURL(/featureId=none$/);

  await ownerPage.goto("/acme/all-tasks");
  await expect(ownerPage.getByRole("group", { name: "Filter tasks" }).getByRole("button", { name: "Status" })).toBeVisible();
  await expect(ownerPage.getByRole("group", { name: "Filter tasks" }).getByRole("button", { name: /^Feature/ })).toHaveCount(0);
});

test("the board ignores a feature in the address that the project no longer has", async ({ ownerPage }) => {
  const feature = await storeFeature(ownerPage, `Checkout ${stamp()}`);
  const title = `Still shown ${stamp()}`;
  await storeTask(ownerPage, { title });
  await ownerPage.goto(`${PROJECT}?featureId=00000000-0000-4000-8000-000000000000`);
  await expect(card(ownerPage, title)).toBeVisible();

  await ownerPage.goto(`${PROJECT}?featureId=${feature.id}`);
  await expect(ownerPage.getByRole("button", { name: "Clear", exact: true })).toBeVisible();
  await expect(card(ownerPage, title)).toHaveCount(0);
});
