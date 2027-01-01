import { devices, type Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { stamp } from "./helpers";
import { storageStatePath } from "./users";

const PHONE = { width: 390, height: 844 };
const PROJECT = "/acme/mobile-app";
const API = `/api${PROJECT}`;
const COMFORTABLE_TOUCH_PX = 44;
const WHOLE = { ratio: 0.98 };
const MISSED_ANSWER_REPEATED_MS = 7_000;

interface Named {
  id: string;
  name: string;
}

const lane = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const laneNames = (page: Page) => page.getByRole("main").getByRole("region").getByRole("heading", { level: 2 });
const nameInput = (page: Page) => page.getByLabel("Feature name");
const newFeature = (page: Page) => page.getByRole("button", { name: "New feature", exact: true });
const manage = (page: Page, name: string) => page.getByRole("button", { name: `Manage ${name}`, exact: true });
const finishedToggle = (page: Page) => page.getByRole("button", { name: /^Finished \(\d+\)$/ });
const finishedRows = (page: Page) => page.getByRole("list", { name: "Finished features" }).getByRole("listitem");

const overflowsSideways = (page: Page) =>
  page.evaluate(() => [...document.querySelectorAll("html, main")].some((element) => element.scrollWidth > element.clientWidth));

const afterNextPaint = (page: Page) =>
  page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));

async function openByFeature(page: Page, address = PROJECT) {
  await page.goto(address);
  await page.getByRole("radio", { name: "By feature" }).click();
  await expect(page.getByRole("radio", { name: "By feature" })).toBeChecked();
}

async function choose(page: Page, feature: string, action: "Rename" | "Mark finished" | "Remove") {
  await manage(page, feature).click();
  await page.getByRole("menuitem", { name: action }).click();
}

async function storeFeature(page: Page, name: string): Promise<Named> {
  const created = await page.request.post(`${API}/features`, { data: { name: `${name} ${stamp()}` } });
  expect(created.ok()).toBe(true);
  return (await created.json()).feature;
}

async function finishFeature(page: Page, { id }: Named) {
  expect((await page.request.patch(`${API}/features/${id}`, { data: { finished: true } })).ok()).toBe(true);
}

async function storeTask(page: Page, title: string, feature?: Named): Promise<string> {
  const created = await page.request.post(`${API}/tasks`, { data: { title, featureId: feature?.id } });
  expect(created.ok()).toBe(true);
  return (await created.json()).task.id;
}

async function listed(page: Page, group: "tasks" | "features"): Promise<string[]> {
  const answer = await (await page.request.get(`${API}/${group}`)).json();
  return answer[group].map(({ id }: Named) => id);
}

async function hold(page: Page, method: string, address: string) {
  let release = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  await page.route(`**${API}${address}`, async (route) => {
    if (route.request().method() === method) await released;
    await route.fallback();
  });
  return release;
}

async function nameFeatureInComposer(page: Page, title: string, name: string) {
  await page.goto(PROJECT);
  await page.getByRole("button", { name: "New task", exact: true }).click();
  await page.getByLabel("Task title").fill(title);
  await page.getByRole("dialog").getByRole("combobox", { name: "Feature" }).click();
  await page.getByRole("option", { name: "New feature..." }).click();
  await expect(nameInput(page)).toBeFocused();
  await page.keyboard.type(name);
}

function tasksSent(page: Page): string[] {
  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && new URL(request.url()).pathname === `${API}/tasks`) sent.push(request.postData() ?? "");
  });
  return sent;
}

async function phonePage(browser: import("@playwright/test").Browser) {
  const context = await browser.newContext({ ...devices["Pixel 7"], viewport: PHONE, storageState: storageStatePath("owner") });
  return context.newPage();
}

let tasksBefore: string[] = [];

test.beforeEach(async ({ ownerPage }) => {
  tasksBefore = await listed(ownerPage, "tasks");
});

test.afterEach(async ({ ownerPage }) => {
  const added = (await listed(ownerPage, "tasks")).filter((id) => !tasksBefore.includes(id));
  for (const id of added) expect((await ownerPage.request.delete(`${API}/tasks/${id}`)).ok()).toBe(true);
  for (const id of await listed(ownerPage, "features")) {
    expect((await ownerPage.request.delete(`${API}/features/${id}`)).ok()).toBe(true);
  }
});

test("the owner adds features on the board, and each gets its row at once", async ({ ownerPage }) => {
  const [first, second] = [`Checkout ${stamp()}`, `Onboarding ${stamp()}`];
  await openByFeature(ownerPage);

  await ownerPage.getByRole("note", { name: "About features" }).getByRole("button", { name: "New feature" }).click();
  await expect(nameInput(ownerPage)).toBeFocused();
  await ownerPage.keyboard.press("Enter");
  await expect(ownerPage.getByText("The feature needs a name")).toBeVisible();
  await ownerPage.keyboard.type("No feature");
  await ownerPage.keyboard.press("Enter");
  await expect(ownerPage.getByText("choose another name")).toBeVisible();
  await expect(nameInput(ownerPage)).toBeFocused();
  await expect(nameInput(ownerPage)).toHaveAttribute("aria-invalid", "true");
  await nameInput(ownerPage).fill(first);
  await ownerPage.keyboard.press("Enter");
  await expect(lane(ownerPage, first)).toBeVisible();
  await expect(manage(ownerPage, first)).toBeFocused();

  await newFeature(ownerPage).click();
  await ownerPage.keyboard.type(first.toUpperCase());
  await ownerPage.keyboard.press("Enter");
  await expect(ownerPage.getByText("This project already has a feature with this name")).toBeVisible();
  await nameInput(ownerPage).fill(second);
  await ownerPage.getByRole("button", { name: "Add", exact: true }).click();
  await expect(laneNames(ownerPage)).toContainText([first, second, "No feature"]);
  await expect(newFeature(ownerPage)).toBeFocused();

  await newFeature(ownerPage).click();
  await ownerPage.keyboard.type("Half a name");
  await ownerPage.keyboard.press("Escape");
  await expect(nameInput(ownerPage)).toHaveCount(0);
  await expect(newFeature(ownerPage)).toBeFocused();
  await ownerPage.reload();
  await expect(laneNames(ownerPage)).toContainText([first, second, "No feature"]);
});

test("a new feature stays on the board when an answer from before it arrives", async ({ ownerPage }) => {
  const name = `At once ${stamp()}`;
  await openByFeature(ownerPage);
  await expect(newFeature(ownerPage)).toBeVisible();
  let releaseOld = () => {};
  let releaseLater = () => {};
  const old = new Promise<void>((resolve) => (releaseOld = resolve));
  const later = new Promise<void>((resolve) => (releaseLater = resolve));
  let asked = 0;
  await ownerPage.route("**/api/acme/workspace", async (route) => {
    asked += 1;
    if (asked > 1) {
      await later;
      await route.fallback();
      return;
    }
    const before = await route.fetch();
    await old;
    await route.fulfill({ response: before });
  });
  const other = await storeFeature(ownerPage, "Someone else's");
  await expect.poll(() => asked).toBe(1);

  await newFeature(ownerPage).click();
  await ownerPage.keyboard.type(name);
  await ownerPage.keyboard.press("Enter");
  await expect(lane(ownerPage, name)).toBeVisible();
  releaseOld();
  await expect.poll(() => asked, { timeout: MISSED_ANSWER_REPEATED_MS }).toBe(2);
  await afterNextPaint(ownerPage);
  expect(await lane(ownerPage, name).count()).toBe(1);
  expect(await lane(ownerPage, other.name).count()).toBe(0);
  releaseLater();
  await expect(lane(ownerPage, other.name)).toBeVisible();
  await expect(lane(ownerPage, name)).toBeVisible();
});

test("adding a feature on a board that is filtered to another feature says why its row is missing", async ({ ownerPage }) => {
  const shown = await storeFeature(ownerPage, "Checkout");
  await openByFeature(ownerPage, `${PROJECT}?featureId=${shown.id}`);
  await newFeature(ownerPage).click();
  await ownerPage.keyboard.type(`Search ${stamp()}`);
  await ownerPage.keyboard.press("Enter");
  await expect(ownerPage.getByText("The filters hide it on this board.")).toBeVisible();
  await expect(laneNames(ownerPage)).toHaveCount(1);
});

test("the keyboard keeps its place when the filter hides the first open feature", async ({ ownerPage }) => {
  await finishFeature(ownerPage, await storeFeature(ownerPage, "Old login"));
  await openByFeature(ownerPage, `${PROJECT}?featureId=none`);
  await newFeature(ownerPage).click();
  await ownerPage.keyboard.type(`Search ${stamp()}`);
  await ownerPage.keyboard.press("Enter");
  await expect(ownerPage.getByText("The filters hide it on this board.")).toBeVisible();
  await expect(newFeature(ownerPage)).toBeFocused();
});

test("adding a feature fits a phone and a finger", async ({ browser, ownerPage }) => {
  await storeFeature(ownerPage, "Checkout");
  const page = await phonePage(browser);
  await openByFeature(page);
  await newFeature(page).scrollIntoViewIfNeeded();
  expect((await newFeature(page).boundingBox())!.height).toBeGreaterThanOrEqual(COMFORTABLE_TOUCH_PX);
  await newFeature(page).click();
  for (const control of [nameInput(page), page.getByRole("button", { name: "Add", exact: true }), page.getByRole("button", { name: "Cancel", exact: true })]) {
    await expect(control).toBeInViewport(WHOLE);
    expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(COMFORTABLE_TOUCH_PX);
  }
  expect(await overflowsSideways(page)).toBe(false);
  await page.context().close();
});

test("only owners and managers are offered to add a feature", async ({ ownerPage, memberPage, clientPage }) => {
  await openByFeature(ownerPage);
  await expect(newFeature(ownerPage)).toBeVisible();
  for (const [page, address] of [[memberPage, PROJECT], [clientPage, "/acme/website-redesign"]] as const) {
    await openByFeature(page, address);
    await expect(page.getByText("An agency owner or a manager of the project can add a feature.")).toBeVisible();
    await expect(newFeature(page)).toHaveCount(0);
  }
});

test("a project manager who does not own the agency manages its features on the board", async ({ ownerPage, memberPage }) => {
  const people = await (await memberPage.request.get("/api/auth/me")).json();
  const feature = await storeFeature(ownerPage, "Checkout");
  const added = await ownerPage.request.post(`${API}/members`, { data: { email: people.user.email, role: "manager" } });
  expect(added.status()).toBe(201);
  try {
    await openByFeature(memberPage);
    await expect(newFeature(memberPage)).toBeVisible();
    await choose(memberPage, feature.name, "Mark finished");
    await finishedToggle(memberPage).click();
    await expect(finishedRows(memberPage).getByRole("button", { name: `Reopen ${feature.name}` })).toBeVisible();
  } finally {
    expect((await ownerPage.request.delete(`${API}/members/${people.user.id}`)).ok()).toBe(true);
  }
});

test("the text of a new feature stays when the last open feature is finished, or the first is added, by someone else", async ({ ownerPage }) => {
  await openByFeature(ownerPage);
  await newFeature(ownerPage).click();
  await nameInput(ownerPage).fill("Half a feature");
  const feature = await storeFeature(ownerPage, "Checkout");
  await expect(lane(ownerPage, feature.name)).toBeVisible();
  await expect(nameInput(ownerPage)).toHaveValue("Half a feature");
  await ownerPage.keyboard.press("Escape");

  await newFeature(ownerPage).click();
  await nameInput(ownerPage).fill("Half another");
  await finishFeature(ownerPage, feature);
  await expect(ownerPage.getByText("No open features")).toBeVisible();
  await expect(nameInput(ownerPage)).toHaveValue("Half another");
});

test("the owner renames a feature in its row", async ({ ownerPage }) => {
  const feature = await storeFeature(ownerPage, "Checkout");
  const other = await storeFeature(ownerPage, "Search");
  await openByFeature(ownerPage);

  await manage(ownerPage, feature.name).focus();
  await ownerPage.keyboard.press("Enter");
  await expect(ownerPage.getByRole("menuitem")).toHaveText(["Rename", "Mark finished", "Remove"]);
  await ownerPage.getByRole("menuitem", { name: "Rename" }).press("Enter");
  await expect(nameInput(ownerPage)).toBeFocused();
  await expect(nameInput(ownerPage)).toHaveValue(feature.name);
  await nameInput(ownerPage).fill(other.name);
  await ownerPage.keyboard.press("Enter");
  await expect(ownerPage.getByText("This project already has a feature with this name")).toBeVisible();
  await expect(nameInput(ownerPage)).toBeFocused();
  await nameInput(ownerPage).fill(`${feature.name} flow`);
  await ownerPage.keyboard.press("Enter");
  await expect(lane(ownerPage, `${feature.name} flow`)).toBeVisible();
  await expect(manage(ownerPage, `${feature.name} flow`)).toBeFocused();

  await choose(ownerPage, `${feature.name} flow`, "Rename");
  await ownerPage.keyboard.press("Escape");
  await expect(nameInput(ownerPage)).toHaveCount(0);
  await expect(manage(ownerPage, `${feature.name} flow`)).toBeFocused();
  await expect(manage(ownerPage, "No feature")).toHaveCount(0);
});

test("finishing a feature takes its row away, and keeps the text in an open form", async ({ ownerPage }) => {
  const finishing = await storeFeature(ownerPage, "Checkout");
  const staying = await storeFeature(ownerPage, "Onboarding");
  await openByFeature(ownerPage);
  await newFeature(ownerPage).click();
  await nameInput(ownerPage).fill("Half a feature");

  let answer = () => {};
  const released = new Promise<void>((resolve) => (answer = resolve));
  await ownerPage.route(`**${API}/features/${finishing.id}`, async (route) => {
    await released;
    await route.continue();
  });
  await choose(ownerPage, finishing.name, "Mark finished");
  await expect(ownerPage.getByRole("menu")).toHaveCount(0);
  await expect(manage(ownerPage, finishing.name)).toBeFocused();
  await nameInput(ownerPage).focus();
  await ownerPage.keyboard.press("End");
  await ownerPage.keyboard.type(" and more");
  answer();
  await expect(lane(ownerPage, finishing.name)).toHaveCount(0);
  await expect(lane(ownerPage, staying.name)).toBeVisible();
  await expect(nameInput(ownerPage)).toHaveValue("Half a feature and more");
  await expect(nameInput(ownerPage)).toBeFocused();
});

test("the keyboard goes to the nearest row when a feature is finished", async ({ ownerPage }) => {
  const first = await storeFeature(ownerPage, "First");
  const second = await storeFeature(ownerPage, "Second");
  const third = await storeFeature(ownerPage, "Third");
  await openByFeature(ownerPage);
  await choose(ownerPage, second.name, "Mark finished");
  await expect(lane(ownerPage, second.name)).toHaveCount(0);
  await expect(manage(ownerPage, third.name)).toBeFocused();
  await choose(ownerPage, third.name, "Mark finished");
  await expect(lane(ownerPage, third.name)).toHaveCount(0);
  await expect(manage(ownerPage, first.name)).toBeFocused();
  await choose(ownerPage, first.name, "Mark finished");
  await expect(lane(ownerPage, first.name)).toHaveCount(0);
  await expect(finishedToggle(ownerPage)).toBeFocused();
});

test("the keyboard keeps its place when the answer comes before the menu has closed", async ({ ownerPage }) => {
  const feature = await storeFeature(ownerPage, "Checkout");
  await ownerPage.route("**/api/acme/workspace", (route) => route.abort());
  await ownerPage.route(`**${API}/features/${feature.id}`, (route) =>
    route.fulfill({ json: { feature: { ...feature, finishedAt: new Date().toISOString() } } }),
  );
  await openByFeature(ownerPage);
  await manage(ownerPage, feature.name).focus();
  await ownerPage.keyboard.press("Enter");
  await ownerPage.getByRole("menuitem", { name: "Mark finished" }).press("Enter");
  await expect(lane(ownerPage, feature.name)).toHaveCount(0);
  await expect(ownerPage.getByRole("menu")).toHaveCount(0);
  await expect(finishedToggle(ownerPage)).toBeFocused();
});

test("removing a feature says where its tasks go, and moves them there", async ({ ownerPage }) => {
  const feature = await storeFeature(ownerPage, "Checkout");
  const title = `Grouped ${stamp()}`;
  await storeTask(ownerPage, title, feature);
  await storeTask(ownerPage, `${title} too`, feature);
  await openByFeature(ownerPage);
  await ownerPage.getByLabel("Search tasks").fill(`${title} too`);
  await expect(lane(ownerPage, feature.name).locator("[data-open-task]")).toHaveCount(1);
  await choose(ownerPage, feature.name, "Remove");
  await expect(lane(ownerPage, feature.name)).toContainText(`Remove ${feature.name}? Its 2 tasks move to No feature.`);
  await ownerPage.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(lane(ownerPage, feature.name)).toHaveCount(0);
  await expect(lane(ownerPage, "No feature")).toContainText(`${title} too`);
  await expect(newFeature(ownerPage)).toBeFocused();
});

test("a removal that ends leaves the form alone that was opened meanwhile", async ({ ownerPage }) => {
  const feature = await storeFeature(ownerPage, "Checkout");
  await storeFeature(ownerPage, "Search");
  const release = await hold(ownerPage, "DELETE", `/features/${feature.id}`);
  await openByFeature(ownerPage);
  await choose(ownerPage, feature.name, "Remove");
  await ownerPage.getByRole("button", { name: "Remove", exact: true }).click();
  await newFeature(ownerPage).click();
  await ownerPage.keyboard.type("Half a feature");
  release();
  await expect(lane(ownerPage, feature.name)).toHaveCount(0);
  await ownerPage.keyboard.type(" and more");
  await expect(nameInput(ownerPage)).toHaveValue("Half a feature and more");
  await expect(nameInput(ownerPage)).toBeFocused();
});

test("an addition that ends leaves the form alone that was opened meanwhile", async ({ ownerPage }) => {
  const feature = await storeFeature(ownerPage, "Checkout");
  const name = `Search ${stamp()}`;
  const release = await hold(ownerPage, "POST", "/features");
  await openByFeature(ownerPage);
  await newFeature(ownerPage).click();
  await ownerPage.keyboard.type(name);
  await ownerPage.keyboard.press("Enter");
  await choose(ownerPage, feature.name, "Rename");
  await nameInput(ownerPage).fill("Half a name");
  release();
  await expect(lane(ownerPage, name)).toBeVisible();
  await expect(nameInput(ownerPage)).toHaveValue("Half a name");
  await expect(nameInput(ownerPage)).toBeFocused();
});

test("a refused name is reported even when its field is gone", async ({ ownerPage }) => {
  const feature = await storeFeature(ownerPage, "Checkout");
  const release = await hold(ownerPage, "POST", "/features");
  await openByFeature(ownerPage);
  await newFeature(ownerPage).click();
  await ownerPage.keyboard.type(feature.name);
  await ownerPage.keyboard.press("Enter");
  await choose(ownerPage, feature.name, "Rename");
  await expect(nameInput(ownerPage)).toBeFocused();
  release();
  await expect(ownerPage.getByText("This project already has a feature with this name")).toBeVisible();
  await expect(ownerPage.getByText(`"${feature.name}" was not saved.`)).toBeVisible();
  await expect(nameInput(ownerPage)).not.toHaveAttribute("aria-invalid", "true");
});

test("the keyboard keeps its place when a feature cannot be finished", async ({ ownerPage }) => {
  const feature = await storeFeature(ownerPage, "Checkout");
  await ownerPage.route(`**${API}/features/${feature.id}`, (route) =>
    route.fulfill({ status: 500, json: { error: "The server is having a bad day" } }),
  );
  await openByFeature(ownerPage);
  await manage(ownerPage, feature.name).focus();
  await ownerPage.keyboard.press("Enter");
  await ownerPage.getByRole("menuitem", { name: "Mark finished" }).press("Enter");
  await expect(ownerPage.getByText("The server is having a bad day")).toBeVisible();
  await expect(manage(ownerPage, feature.name)).toBeFocused();
  await expect(lane(ownerPage, feature.name)).toBeVisible();
});

for (const [action, form] of [
  ["Remove", (page: Page) => page.getByRole("button", { name: "Keep", exact: true })],
  ["Rename", nameInput],
] as const) {
  test(`${action} closes when someone else finishes the feature, and the keyboard keeps its place`, async ({ ownerPage }) => {
    const feature = await storeFeature(ownerPage, "Checkout");
    await openByFeature(ownerPage);
    await choose(ownerPage, feature.name, action);
    await expect(form(ownerPage)).toBeFocused();
    await finishFeature(ownerPage, feature);
    await expect(lane(ownerPage, feature.name)).toHaveCount(0);
    await expect(finishedToggle(ownerPage)).toBeFocused();
    await ownerPage.keyboard.press("Enter");
    await finishedRows(ownerPage).getByRole("button", { name: `Reopen ${feature.name}` }).click();
    await expect(manage(ownerPage, feature.name)).toBeFocused();
    await expect(form(ownerPage)).toHaveCount(0);
  });
}

test("the menu of a feature with a long name fits a phone and a finger", async ({ browser, ownerPage }) => {
  const feature = await storeFeature(ownerPage, `Checkout ${"with a long name ".repeat(2)}`);
  const page = await phonePage(browser);
  await openByFeature(page);
  await expect(manage(page, feature.name)).toBeInViewport(WHOLE);
  const button = (await manage(page, feature.name).boundingBox())!;
  expect(Math.min(button.width, button.height)).toBeGreaterThanOrEqual(COMFORTABLE_TOUCH_PX);
  await manage(page, feature.name).click();
  for (const item of await page.getByRole("menuitem").all()) {
    await expect.poll(async () => (await item.boundingBox())!.height).toBeGreaterThanOrEqual(COMFORTABLE_TOUCH_PX);
  }
  await page.getByRole("menuitem", { name: "Remove" }).click();
  for (const name of ["Remove", "Keep"]) {
    const answer = page.getByRole("button", { name, exact: true });
    await expect(answer).toBeInViewport(WHOLE);
    expect((await answer.boundingBox())!.height).toBeGreaterThanOrEqual(COMFORTABLE_TOUCH_PX);
  }
  expect(await overflowsSideways(page)).toBe(false);
  await page.context().close();
});

test("a person who does not manage the project sees the rows of the features without a menu", async ({ ownerPage, memberPage }) => {
  const feature = await storeFeature(ownerPage, "Checkout");
  await openByFeature(ownerPage);
  await expect(manage(ownerPage, feature.name)).toBeVisible();
  await openByFeature(memberPage);
  await expect(lane(memberPage, feature.name)).toBeVisible();
  await expect(memberPage.getByRole("button", { name: /^Manage / })).toHaveCount(0);
});

test("finished features are listed in one closed row under the board, and are reopened or removed there", async ({ ownerPage }) => {
  const done = await storeFeature(ownerPage, "Old login");
  const open = await storeFeature(ownerPage, "Checkout");
  const title = `Finished work ${stamp()}`;
  await storeTask(ownerPage, title, done);
  await openByFeature(ownerPage);
  await expect(finishedToggle(ownerPage)).toHaveCount(0);

  await choose(ownerPage, done.name, "Mark finished");
  await expect(finishedToggle(ownerPage)).toHaveText("Finished (1)");
  await expect(finishedToggle(ownerPage)).toHaveAttribute("aria-expanded", "false");
  await expect(finishedRows(ownerPage)).toHaveCount(0);
  await expect(ownerPage.getByText("1 task of a finished feature is not shown here. It is in the Columns view.")).toBeVisible();

  await finishedToggle(ownerPage).press("Enter");
  await expect(finishedToggle(ownerPage)).toHaveAttribute("aria-expanded", "true");
  await expect(finishedRows(ownerPage)).toHaveCount(1);
  await expect(finishedRows(ownerPage)).toContainText(done.name);
  await expect(finishedRows(ownerPage)).toContainText("1 task");
  await finishedRows(ownerPage).getByRole("button", { name: `Reopen ${done.name}` }).click();
  await expect(lane(ownerPage, done.name)).toContainText(title);
  await expect(finishedToggle(ownerPage)).toHaveCount(0);
  await expect(manage(ownerPage, done.name)).toBeFocused();

  await choose(ownerPage, open.name, "Mark finished");
  await choose(ownerPage, done.name, "Mark finished");
  await expect(finishedToggle(ownerPage)).toHaveText("Finished (2)");
  await expect(ownerPage.getByText("No open features")).toBeVisible();
  await finishedToggle(ownerPage).click();
  const row = finishedRows(ownerPage).filter({ hasText: done.name });
  await row.getByRole("button", { name: `Remove ${done.name}` }).click();
  await expect(row).toContainText(`Remove ${done.name}? Its 1 task moves to No feature.`);
  await row.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(finishedToggle(ownerPage)).toHaveText("Finished (1)");
  await expect(finishedToggle(ownerPage)).toBeFocused();
  await expect(lane(ownerPage, "No feature")).toContainText(title);
});

test("the keyboard keeps its place when a finished feature cannot be reopened", async ({ ownerPage }) => {
  const feature = await storeFeature(ownerPage, "Old login");
  await finishFeature(ownerPage, feature);
  await ownerPage.route(`**${API}/features/${feature.id}`, (route) =>
    route.fulfill({ status: 500, json: { error: "The server is having a bad day" } }),
  );
  await openByFeature(ownerPage);
  await finishedToggle(ownerPage).click();
  const reopen = ownerPage.getByRole("button", { name: `Reopen ${feature.name}` });
  await reopen.focus();
  await ownerPage.keyboard.press("Enter");
  await expect(ownerPage.getByText("The server is having a bad day")).toBeVisible();
  await expect(reopen).toBeEnabled();
  await expect(reopen).toBeFocused();
});

test("the finished features fit a phone and a finger", async ({ browser, ownerPage }) => {
  const feature = await storeFeature(ownerPage, `Old login ${"with a long name ".repeat(2)}`);
  await storeTask(ownerPage, `Finished work ${stamp()}`, feature);
  await finishFeature(ownerPage, feature);
  const page = await phonePage(browser);
  await openByFeature(page);
  await finishedToggle(page).click();
  for (const button of [finishedToggle(page), page.getByRole("button", { name: `Reopen ${feature.name}` }), page.getByRole("button", { name: `Remove ${feature.name}` })]) {
    await button.scrollIntoViewIfNeeded();
    await expect(button).toBeInViewport(WHOLE);
    expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(COMFORTABLE_TOUCH_PX);
  }
  expect(await overflowsSideways(page)).toBe(false);
  await page.context().close();
});

test("a person who does not manage the project can read the finished features but not change them", async ({ ownerPage, memberPage }) => {
  const feature = await storeFeature(ownerPage, "Old login");
  await finishFeature(ownerPage, feature);
  await openByFeature(memberPage);
  await finishedToggle(memberPage).click();
  await expect(finishedRows(memberPage)).toContainText(feature.name);
  await expect(finishedRows(memberPage).getByRole("button")).toHaveCount(0);
});

test("the owner adds a feature from an open task, which then belongs to it", async ({ ownerPage }) => {
  const name = `Checkout ${stamp()}`;
  const task = await storeTask(ownerPage, `Picked ${stamp()}`);
  await ownerPage.goto(`${PROJECT}/tasks/${task}`);
  const dialog = ownerPage.getByRole("dialog");
  const picker = dialog.getByRole("combobox", { name: "Feature" });
  await picker.click();
  await expect(ownerPage.getByRole("option")).toHaveText(["No feature", "New feature..."]);
  await ownerPage.getByRole("option", { name: "New feature..." }).click();
  await expect(nameInput(ownerPage)).toBeFocused();
  await ownerPage.keyboard.press("Escape");
  await expect(picker).toBeFocused();
  await expect(picker).toContainText("No feature");

  await picker.press("Enter");
  await expect(ownerPage.getByRole("option", { name: "No feature" })).toBeFocused();
  await ownerPage.keyboard.press("End");
  await expect(ownerPage.getByRole("option", { name: "New feature..." })).toBeFocused();
  await ownerPage.keyboard.press("Enter");
  await expect(nameInput(ownerPage)).toBeFocused();
  await ownerPage.keyboard.type("No feature");
  await ownerPage.keyboard.press("Enter");
  await expect(dialog.getByText("choose another name")).toBeVisible();
  await nameInput(ownerPage).fill(name);
  await ownerPage.keyboard.press("Enter");
  await expect(picker).toContainText(name);
  await expect(picker).toBeFocused();
  await expect(dialog).toContainText(`changed the feature from No feature to ${name}`);
  await ownerPage.reload();
  await expect(picker).toContainText(name);
});

test("the owner adds a feature from the composer, and the new task gets it", async ({ ownerPage }) => {
  const name = `Search ${stamp()}`;
  const title = `Composed ${stamp()}`;
  await ownerPage.goto(PROJECT);
  await ownerPage.getByRole("button", { name: "New task", exact: true }).click();
  await ownerPage.getByLabel("Task title").fill(title);
  const dialog = ownerPage.getByRole("dialog");
  const picker = dialog.getByRole("combobox", { name: "Feature" });
  await picker.click();
  await ownerPage.getByRole("option", { name: "New feature..." }).click();
  await ownerPage.keyboard.type(name);
  await ownerPage.keyboard.press("ControlOrMeta+Enter");
  await expect(picker).toContainText(name);
  await expect(dialog.getByLabel("Task title")).toHaveValue(title);
  await ownerPage.getByRole("button", { name: "Create", exact: true }).click();
  await expect(ownerPage.getByRole("dialog", { name: title }).getByRole("combobox", { name: "Feature" })).toContainText(name);
});

test("a task is not created while the name of its feature is half typed", async ({ ownerPage }) => {
  const name = `Search ${stamp()}`;
  const title = `Composed ${stamp()}`;
  const sent = tasksSent(ownerPage);
  await nameFeatureInComposer(ownerPage, title, name);
  const create = ownerPage.getByRole("button", { name: "Create", exact: true });
  for (const submit of [
    () => create.click(),
    () => ownerPage.getByLabel("Task title").press("Enter"),
    () => ownerPage.getByLabel("Task title").press("ControlOrMeta+Enter"),
  ]) {
    await submit();
    await expect(ownerPage.getByText("Add the feature or cancel it first")).toBeVisible();
    await expect(nameInput(ownerPage)).toBeFocused();
    await expect(nameInput(ownerPage)).toHaveValue(name);
  }
  expect(sent).toEqual([]);
  await ownerPage.keyboard.press("Enter");
  await expect(ownerPage.getByRole("dialog").getByRole("combobox", { name: "Feature" })).toContainText(name);
  await create.click();
  await expect(ownerPage.getByRole("dialog", { name: title }).getByRole("combobox", { name: "Feature" })).toContainText(name);
});

test("a task is not created while its feature is being added", async ({ ownerPage }) => {
  const name = `Search ${stamp()}`;
  const sent = tasksSent(ownerPage);
  const release = await hold(ownerPage, "POST", "/features");
  await nameFeatureInComposer(ownerPage, `Composed ${stamp()}`, name);
  await ownerPage.keyboard.press("Enter");
  await ownerPage.getByRole("button", { name: "Create", exact: true }).click();
  await expect(ownerPage.getByText("The feature is still being added")).toBeVisible();
  await expect(nameInput(ownerPage)).toBeFocused();
  release();
  await expect(ownerPage.getByRole("dialog").getByRole("combobox", { name: "Feature" })).toContainText(name);
  expect(sent).toEqual([]);
});

test("Escape in the name of a feature leaves the composer open, also while the feature is saved", async ({ ownerPage }) => {
  const title = `Composed ${stamp()}`;
  const name = `Search ${stamp()}`;
  const release = await hold(ownerPage, "POST", "/features");
  await nameFeatureInComposer(ownerPage, title, name);
  const picker = ownerPage.getByRole("dialog").getByRole("combobox", { name: "Feature" });
  await ownerPage.keyboard.press("Escape");
  await expect(picker).toBeFocused();
  await picker.click();
  await ownerPage.getByRole("option", { name: "New feature..." }).click();
  await ownerPage.keyboard.type(name);
  await ownerPage.keyboard.press("Enter");
  await expect(ownerPage.getByRole("button", { name: "Add", exact: true })).toBeDisabled();
  await ownerPage.keyboard.press("Tab");
  await ownerPage.keyboard.press("Escape");
  await afterNextPaint(ownerPage);
  await expect(ownerPage.getByLabel("Task title")).toHaveValue(title);
  release();
  await expect(picker).toContainText(name);
  await expect(picker).toBeFocused();
});

test("adding a feature from an open task fits a phone and a finger", async ({ browser, ownerPage }) => {
  const task = await storeTask(ownerPage, `Picked ${stamp()}`);
  const page = await phonePage(browser);
  await page.goto(`${PROJECT}/tasks/${task}`);
  await page.getByRole("combobox", { name: "Feature" }).click();
  await page.getByRole("option", { name: "New feature..." }).click();
  for (const control of [nameInput(page), page.getByRole("button", { name: "Add", exact: true }), page.getByRole("button", { name: "Cancel", exact: true })]) {
    await expect(control).toBeInViewport(WHOLE);
    expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(COMFORTABLE_TOUCH_PX);
  }
  expect(await overflowsSideways(page)).toBe(false);
  await page.context().close();
});

test("a person who does not manage the project is offered only the open features", async ({ ownerPage, memberPage }) => {
  const feature = await storeFeature(ownerPage, "Checkout");
  const task = await storeTask(ownerPage, `Picked ${stamp()}`);
  await ownerPage.goto(`${PROJECT}/tasks/${task}`);
  await ownerPage.getByRole("combobox", { name: "Feature" }).click();
  await expect(ownerPage.getByRole("option")).toHaveText(["No feature", feature.name, "New feature..."]);
  await memberPage.goto(`${PROJECT}/tasks/${task}`);
  await memberPage.getByRole("combobox", { name: "Feature" }).click();
  await expect(memberPage.getByRole("option")).toHaveText(["No feature", feature.name]);
});
