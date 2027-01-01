import { expect, test } from "./fixtures";
import { refusePush, stamp } from "./helpers";

const BOARD = "/acme/website-redesign";
const TASKS_API = `/api${BOARD}/tasks`;
const SEVERAL_FETCHES_MS = 12_000;
const LONGER_THAN_A_RECENT_REQUEST_MS = 1_200;
const ENOUGH_TO_SHOW_AN_ERROR = 3;

const isTaskList = (url: URL) => url.pathname === TASKS_API;

test.beforeEach(({ ownerPage }) => refusePush(ownerPage));

test("coming back to the tab replaces a stuck request at once, and shows no error for it", async ({ ownerPage }) => {
  await ownerPage.goto(BOARD);
  let asked = 0;
  await ownerPage.route(isTaskList, async (route) => {
    asked += 1;
    if (asked > ENOUGH_TO_SHOW_AN_ERROR + 1) await route.continue();
  });
  const comeBack = () => ownerPage.evaluate(() => window.dispatchEvent(new Event("focus")));

  await expect.poll(() => asked, { timeout: SEVERAL_FETCHES_MS }).toBe(1);
  for (let returns = 1; returns <= ENOUGH_TO_SHOW_AN_ERROR; returns += 1) {
    await ownerPage.waitForTimeout(LONGER_THAN_A_RECENT_REQUEST_MS);
    await comeBack();
    await expect.poll(() => asked, { timeout: 2000 }).toBe(returns + 1);
  }
  await expect(ownerPage.getByText("Could not reach the server")).toHaveCount(0);

  const title = `After the sleep ${stamp()}`;
  expect((await ownerPage.request.post(TASKS_API, { data: { title } })).ok()).toBe(true);
  await ownerPage.waitForTimeout(LONGER_THAN_A_RECENT_REQUEST_MS);
  await comeBack();
  await expect(ownerPage.getByText(title)).toBeVisible({ timeout: 3000 });
});

test("leaving the board cancels the request that is under way", async ({ ownerPage }) => {
  await ownerPage.goto(BOARD);
  let caught = () => {};
  const held = new Promise<void>((resolve) => (caught = resolve));
  await ownerPage.route(isTaskList, () => caught());
  await held;
  const cancelled = ownerPage.waitForEvent("requestfailed", {
    predicate: (request) => isTaskList(new URL(request.url())),
    timeout: 5000,
  });
  await ownerPage.getByRole("navigation", { name: "Agency" }).getByRole("link", { name: "All tasks" }).click();
  await expect(ownerPage.getByRole("heading", { name: "All tasks" })).toBeVisible();
  await cancelled;
});
