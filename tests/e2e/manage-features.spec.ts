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

const overflowsSideways = (page: Page) =>
  page.evaluate(() => [...document.querySelectorAll("html, main")].some((element) => element.scrollWidth > element.clientWidth));

async function openByFeature(page: Page, address = PROJECT) {
  await page.goto(address);
  await page.getByRole("radio", { name: "By feature" }).click();
  await expect(page.getByRole("radio", { name: "By feature" })).toBeChecked();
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
  let release = () => {};
  const added = new Promise<void>((resolve) => (release = resolve));
  let answeredOld = false;
  await ownerPage.route("**/api/acme/workspace", async (route) => {
    const before = await route.fetch();
    if (!answeredOld) await added;
    await route.fulfill({ response: before });
    answeredOld = true;
  });
  const asked = ownerPage.waitForRequest("**/api/acme/workspace");
  const other = await storeFeature(ownerPage, "Someone else's");
  await asked;

  await newFeature(ownerPage).click();
  await ownerPage.keyboard.type(name);
  await ownerPage.keyboard.press("Enter");
  await expect(lane(ownerPage, name)).toBeVisible();
  release();
  await expect.poll(() => answeredOld).toBe(true);
  await expect(lane(ownerPage, name)).toBeVisible();
  await expect(lane(ownerPage, other.name)).toBeVisible({ timeout: MISSED_ANSWER_REPEATED_MS });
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
