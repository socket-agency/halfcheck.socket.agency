import { expect, test } from "./fixtures";
import { stamp } from "./helpers";

test("a signed-in user can create an agency, then a project with a valid address", async ({ ownerPage }) => {
  const suffix = stamp();
  await ownerPage.goto("/agencies?create=1");
  const dialog = ownerPage.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(`${new URL(ownerPage.url()).host}/`, { exact: true })).toBeVisible();
  await dialog.getByLabel("Name").fill(`E2E Agency ${suffix}`);
  await expect(dialog.getByLabel("Address")).toHaveValue(`e2e-agency-${suffix}`);
  await dialog.getByRole("button", { name: /create agency/i }).click();
  await expect(ownerPage).toHaveURL(new RegExp(`/e2e-agency-${suffix}$`));
  await expect(ownerPage.getByText("Start with a project")).toBeVisible();

  await ownerPage.getByRole("navigation", { name: "Agency" }).getByRole("button", { name: "New project" }).click();
  const projectDialog = ownerPage.getByRole("dialog");
  await projectDialog.getByLabel("Name").fill("Settings");
  await expect(projectDialog.getByLabel("Address")).toHaveValue("settings");
  await projectDialog.getByRole("button", { name: "Create project" }).click();
  await expect(projectDialog.getByRole("alert")).toBeVisible();
  await expect(ownerPage).toHaveURL(new RegExp(`/e2e-agency-${suffix}$`));

  await projectDialog.getByLabel("Name").fill("Launch");
  await expect(projectDialog.getByLabel("Address")).toHaveValue("launch");
  await projectDialog.getByRole("button", { name: "Create project" }).click();
  await expect(ownerPage).toHaveURL(new RegExp(`/e2e-agency-${suffix}/launch$`));
  await expect(ownerPage.getByRole("navigation", { name: "Agency" }).getByRole("link", { name: "Launch" })).toBeVisible();
});
