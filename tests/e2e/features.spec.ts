import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { stamp } from "./helpers";

const PHONE = { width: 390, height: 844 };
const PROJECT = "/acme/mobile-app";
const SETTINGS = `${PROJECT}/settings`;
const REFRESH_SETTLED_MS = 6_000;

const section = (page: Page) => page.getByRole("region", { name: "Features" });
const nameInput = (page: Page) => section(page).getByLabel("Feature name");

const overflowsSideways = (page: Page) =>
  page.evaluate(() => [...document.querySelectorAll("html, main")].some((element) => element.scrollWidth > element.clientWidth));

async function addFeature(page: Page, name: string) {
  await section(page).getByRole("button", { name: /^Add (a|the first) feature$/ }).click();
  await nameInput(page).fill(name);
  await section(page).getByRole("button", { name: "Add feature" }).click();
}

test.afterEach(async ({ ownerPage }) => {
  const url = `/api${PROJECT}/features`;
  const { features } = await (await ownerPage.request.get(url)).json();
  for (const { id } of features) expect((await ownerPage.request.delete(`${url}/${id}`)).ok()).toBe(true);
});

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

test("a feature that someone else adds appears in the open settings after the owner's next change", async ({ ownerPage }) => {
  const [own, other] = [`Own ${stamp()}`, `Other ${stamp()}`];
  await ownerPage.goto(SETTINGS);
  await ownerPage.request.post(`/api${PROJECT}/features`, { data: { name: other } });
  await addFeature(ownerPage, own);
  await expect(section(ownerPage).getByRole("listitem")).toContainText([other, own]);
});

test("a client does not reach the features of the project settings", async ({ clientPage }) => {
  await clientPage.goto("/acme/website-redesign/settings");
  await expect(clientPage.getByRole("heading", { name: "Not available to you" })).toBeVisible();
  await expect(section(clientPage)).toHaveCount(0);
});
