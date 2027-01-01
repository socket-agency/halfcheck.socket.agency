import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { stamp } from "./helpers";

const BOARD = "/acme/website-redesign";
const SEVERAL_FETCHES_MS = 12_000;

const sessionEnded = (page: Page) => page.getByRole("alert").filter({ hasText: "Your session ended. Sign in again to see updates." });

for (const address of [`${BOARD}?priority=high`, "/acme/all-tasks?priority=high"]) {
  test(`an ended session offers to sign in and come back to ${address}`, async ({ ownerPage }) => {
    await ownerPage.goto(address);
    await expect(ownerPage.getByRole("heading", { level: 1 })).toBeVisible();
    await ownerPage.context().clearCookies();
    const bar = sessionEnded(ownerPage);
    await expect(bar).toBeVisible({ timeout: SEVERAL_FETCHES_MS });
    await expect(bar.getByRole("button", { name: "Retry" })).toHaveCount(0);

    await bar.getByRole("link", { name: "Sign in" }).click();
    await expect(ownerPage).toHaveURL(`/login?next=${encodeURIComponent(address)}`);
    await expect(ownerPage.getByLabel("Password")).toBeVisible();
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
