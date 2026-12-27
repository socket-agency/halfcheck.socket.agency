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
