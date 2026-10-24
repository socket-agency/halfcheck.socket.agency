import { expect, test } from "./fixtures";
import { stamp } from "./helpers";
import { E2E_USERS } from "./users";

test("renaming yourself updates the sidebar, and changing the email asks for the password", async ({ ownerPage }) => {
  const name = `Mykola ${stamp()}`;
  await ownerPage.goto("/account");
  const profile = ownerPage.locator("form").filter({ has: ownerPage.getByLabel("Email") });
  await profile.getByLabel("Name").fill(name);
  await profile.getByRole("button", { name: "Save changes" }).click();
  await expect(ownerPage.getByText("Profile saved")).toBeVisible();

  await ownerPage.goto("/acme");
  await expect(ownerPage.getByRole("link", { name: new RegExp(name) })).toBeVisible();

  await ownerPage.goto("/account");
  await expect(profile.getByLabel("Current password")).toHaveCount(0);
  await profile.getByLabel("Email").fill("someone-else@example.com");
  await expect(profile.getByLabel("Current password")).toBeVisible();
  await profile.getByLabel("Current password").fill("wrong-password");
  await profile.getByRole("button", { name: "Save changes" }).click();
  await expect(profile.getByRole("alert")).toBeVisible();

  await profile.getByLabel("Email").fill(E2E_USERS.owner.email);
  await profile.getByLabel("Name").fill(E2E_USERS.owner.name);
  await profile.getByRole("button", { name: "Save changes" }).click();
  await expect(ownerPage.getByText("Profile saved")).toBeVisible();
});
