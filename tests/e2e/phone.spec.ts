import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";

const PHONE = { width: 390, height: 844 };

const isCutOff = (text: Locator) => text.evaluate((element) => element.scrollWidth > element.clientWidth);

async function openAt(page: Page, path: string) {
  await page.setViewportSize(PHONE);
  await page.goto(path);
}

test("a member's name and email are shown in full on a phone", async ({ ownerPage }) => {
  await openAt(ownerPage, "/acme/members");
  const row = ownerPage.getByRole("listitem").filter({ hasText: "Jane" });
  await expect(row.getByRole("combobox", { name: "Role of Jane" })).toBeVisible();
  expect(await isCutOff(row.locator("p").nth(0))).toBe(false);
  expect(await isCutOff(row.locator("p").nth(1))).toBe(false);
});

test("the task list shows status, priority and due date on a phone without sideways scrolling", async ({ ownerPage }) => {
  await openAt(ownerPage, "/acme/all-tasks");
  const tasks = ownerPage.getByRole("list", { name: "Tasks" });
  const task = tasks.getByRole("listitem").filter({ hasText: "Build REST API for tasks" });
  await expect(task).toContainText("In Progress");
  await expect(task).toContainText("Urgent");
  await expect(task).toContainText("Website Redesign");
  const box = await task.boundingBox();
  expect(box!.x + box!.width).toBeLessThanOrEqual(PHONE.width);
  await expect(ownerPage.getByRole("table")).toBeHidden();
});

test("the assistant button does not cover the last task on a phone", async ({ ownerPage }) => {
  await openAt(ownerPage, "/acme/all-tasks");
  const last = ownerPage.getByRole("list", { name: "Tasks" }).getByRole("listitem").last();
  await last.scrollIntoViewIfNeeded();
  await ownerPage.getByRole("main").evaluate((main) => main.scrollTo(0, main.scrollHeight));
  const item = await last.boundingBox();
  const button = await ownerPage.getByRole("button", { name: "Open assistant" }).boundingBox();
  expect(item!.y + item!.height).toBeLessThanOrEqual(button!.y);
});

test("the assistant fills the whole screen on a phone", async ({ ownerPage }) => {
  await openAt(ownerPage, "/acme/website-redesign");
  await ownerPage.getByRole("button", { name: "Open assistant" }).click();
  const panel = ownerPage.getByRole("dialog", { name: "Assistant" });
  await expect(panel.getByRole("textbox")).toBeVisible();
  await expect.poll(async () => (await panel.boundingBox())?.x).toBe(0);
  const box = await panel.boundingBox();
  expect(box!.width).toBe(PHONE.width);
  expect(box!.height).toBe(PHONE.height);
});

test("the assistant stays a side panel on a wide screen", async ({ ownerPage }) => {
  await ownerPage.setViewportSize({ width: 1280, height: 800 });
  await ownerPage.goto("/acme/website-redesign");
  await ownerPage.getByRole("button", { name: "Open assistant" }).click();
  const panel = ownerPage.getByRole("dialog", { name: "Assistant" });
  await expect(panel.getByRole("textbox")).toBeVisible();
  await expect.poll(async () => (await panel.boundingBox())?.width).toBe(448);
});
