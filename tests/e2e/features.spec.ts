import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { stamp } from "./helpers";

const PHONE = { width: 390, height: 844 };
const PROJECT = "/acme/mobile-app";
const UNASKED_WRITE_MS = 1_500;

const overflowsSideways = (page: Page) =>
  page.evaluate(() => [...document.querySelectorAll("html, main")].some((element) => element.scrollWidth > element.clientWidth));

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
