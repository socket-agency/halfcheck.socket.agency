import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { stamp } from "./helpers";

async function createAgencyWithProject(page: Page, projectName: string): Promise<string> {
  const agencySlug = `e2e-address-${stamp()}`;
  await page.goto("/agencies?create=1");
  const agencyDialog = page.getByRole("dialog");
  await agencyDialog.getByLabel("Name").fill(agencySlug);
  await expect(agencyDialog.getByLabel("Address")).toHaveValue(agencySlug);
  await agencyDialog.getByRole("button", { name: /create agency/i }).click();
  await expect(page).toHaveURL(new RegExp(`/${agencySlug}$`));

  await page.getByRole("navigation", { name: "Agency" }).getByRole("button", { name: "New project" }).click();
  const projectDialog = page.getByRole("dialog");
  await projectDialog.getByLabel("Name").fill(projectName);
  await projectDialog.getByRole("button", { name: "Create project" }).click();
  await expect(page).toHaveURL(new RegExp(`/${agencySlug}/${projectName.toLowerCase()}$`));
  return agencySlug;
}

test("changing a project's address asks first, then old links lead to the new address", async ({ ownerPage }) => {
  const agencySlug = await createAgencyWithProject(ownerPage, "Launch");
  await ownerPage.goto(`/${agencySlug}/launch/settings`);

  await ownerPage.getByLabel("Address", { exact: true }).fill("liftoff");
  await ownerPage.getByRole("button", { name: "Save changes" }).click();

  const warning = ownerPage.getByRole("alertdialog");
  await expect(warning).toContainText(`/${agencySlug}/launch`);
  await expect(warning).toContainText(`/${agencySlug}/liftoff`);
  await warning.getByRole("button", { name: "Keep the address" }).click();
  await expect(warning).toBeHidden();
  await expect(ownerPage).toHaveURL(new RegExp(`/${agencySlug}/launch/settings$`));

  await ownerPage.getByRole("button", { name: "Save changes" }).click();
  await ownerPage.getByRole("alertdialog").getByRole("button", { name: "Change the address" }).click();
  await expect(ownerPage).toHaveURL(new RegExp(`/${agencySlug}/liftoff/settings$`));
  await expect(ownerPage.getByLabel("Address", { exact: true })).toHaveValue("liftoff");

  await ownerPage.goto(`/${agencySlug}/launch?status=todo`);
  await expect(ownerPage).toHaveURL(new RegExp(`/${agencySlug}/liftoff\\?status=todo$`));
  await ownerPage.goto(`/${agencySlug}/launch/members`);
  await expect(ownerPage).toHaveURL(new RegExp(`/${agencySlug}/liftoff/members$`));
});

test("an address that another project had is refused with a reason", async ({ ownerPage }) => {
  const agencySlug = await createAgencyWithProject(ownerPage, "Alpha");
  await ownerPage.goto(`/${agencySlug}/alpha/settings`);
  await ownerPage.getByLabel("Address", { exact: true }).fill("beta");
  await ownerPage.getByRole("button", { name: "Save changes" }).click();
  await ownerPage.getByRole("alertdialog").getByRole("button", { name: "Change the address" }).click();
  await expect(ownerPage).toHaveURL(new RegExp(`/${agencySlug}/beta/settings$`));

  await ownerPage.getByRole("navigation", { name: "Agency" }).getByRole("button", { name: "New project" }).click();
  const projectDialog = ownerPage.getByRole("dialog");
  await projectDialog.getByLabel("Name").fill("Alpha");
  await projectDialog.getByRole("button", { name: "Create project" }).click();

  await expect(projectDialog.getByRole("alert")).toContainText("has it or had it before");
});
