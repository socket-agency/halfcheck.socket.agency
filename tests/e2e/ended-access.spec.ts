import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { refusePush, stamp } from "./helpers";
import { E2E_USERS } from "./users";

const BOARD = "/acme/website-redesign";
const SEVERAL_FETCHES_MS = 12_000;

const sessionEnded = (page: Page) => page.getByRole("alert").filter({ hasText: "Your session ended. Sign in again, then come back to this tab." });

test.beforeEach(({ ownerPage }) => refusePush(ownerPage));

for (const address of [`${BOARD}?priority=high`, "/acme/all-tasks?priority=high"]) {
  test(`an ended session offers to sign in to ${address} in a new tab`, async ({ ownerPage }) => {
    await ownerPage.goto(address);
    await expect(ownerPage.getByRole("heading", { level: 1 })).toBeVisible();
    await ownerPage.context().clearCookies();
    const bar = sessionEnded(ownerPage);
    await expect(bar).toBeVisible({ timeout: SEVERAL_FETCHES_MS });
    await expect(bar.getByRole("button", { name: "Retry" })).toHaveCount(0);

    const opened = ownerPage.context().waitForEvent("page");
    await bar.getByRole("link", { name: "Sign in" }).click();
    const signIn = await opened;
    await expect(signIn).toHaveURL(`/login?next=${encodeURIComponent(address)}`);
    await expect(signIn.getByLabel("Password")).toBeVisible();
    await expect(ownerPage).toHaveURL(address);
  });
}

test("an open task whose session ended offers to sign in and come back to the task", async ({ ownerPage }) => {
  const response = await ownerPage.request.post(`/api${BOARD}/tasks`, { data: { title: `Signed out ${stamp()}` } });
  const { task } = await response.json();
  const address = `${BOARD}/tasks/${task.id}`;
  await ownerPage.goto(address);
  const dialog = ownerPage.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "Delete task" })).toBeVisible();
  await ownerPage.context().clearCookies();
  await expect(sessionEnded(ownerPage).first()).toBeVisible({ timeout: SEVERAL_FETCHES_MS });
  await expect(dialog.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", `/login?next=${encodeURIComponent(address)}`);
});

test("signing in on the new tab keeps what was typed on the first tab, and its updates start again", async ({ ownerPage }) => {
  const title = `Typed while signed out ${stamp()}`;
  const { task } = await (await ownerPage.request.post(`/api${BOARD}/tasks`, { data: { title } })).json();
  await ownerPage.goto(`${BOARD}/tasks/${task.id}`);
  const dialog = ownerPage.getByRole("dialog");
  await dialog.getByRole("button", { name: "Add a description" }).click();
  const description = dialog.getByPlaceholder("What is this about? Markdown works.");
  await description.fill("Half-written");
  await ownerPage.context().clearCookies();
  await expect(sessionEnded(ownerPage).first()).toBeVisible({ timeout: SEVERAL_FETCHES_MS });

  const opened = ownerPage.context().waitForEvent("page");
  await dialog.getByRole("link", { name: "Sign in" }).first().click();
  const signIn = await opened;
  await signIn.getByLabel("Email").fill(E2E_USERS.owner.email);
  await signIn.getByLabel("Password").fill(E2E_USERS.owner.password);
  await signIn.getByRole("button", { name: /^(Log|Sign) in$/ }).click();
  await expect(signIn).toHaveURL(`${BOARD}/tasks/${task.id}`);

  await ownerPage.bringToFront();
  await ownerPage.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(sessionEnded(ownerPage)).toHaveCount(0);
  await expect(description).toHaveValue("Half-written");
  expect((await ownerPage.request.patch(`/api${BOARD}/tasks/${task.id}`, { data: { title: `${title}, renamed` } })).ok()).toBe(true);
  await expect(dialog.getByRole("heading", { name: `${title}, renamed` })).toBeVisible({ timeout: SEVERAL_FETCHES_MS });
});

test("a person who lost access to the project can still retry", async ({ ownerPage }) => {
  await ownerPage.route(
    (url) => url.pathname === `/api${BOARD}/tasks`,
    (route) => route.fulfill({ status: 403, json: { error: "Forbidden" } }),
  );
  await ownerPage.goto(BOARD);
  const bar = ownerPage.getByRole("alert").filter({ hasText: "You no longer have access to this." });
  await expect(bar.getByRole("button", { name: "Retry" })).toBeVisible({ timeout: SEVERAL_FETCHES_MS });
  await expect(bar.getByRole("link", { name: "Sign in" })).toHaveCount(0);
});
