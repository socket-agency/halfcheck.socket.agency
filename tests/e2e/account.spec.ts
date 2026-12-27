import { expect, test } from "./fixtures";
import { stamp } from "./helpers";
import { E2E_USERS } from "./users";

test("renaming yourself updates the sidebar, and the sign-in email cannot be edited", async ({ ownerPage }) => {
  const name = `Mykola ${stamp()}`;
  await ownerPage.goto("/account");
  const profile = ownerPage.locator("form").filter({ has: ownerPage.getByLabel("Email") });
  await profile.getByLabel("Name").fill(name);
  await profile.getByRole("button", { name: "Save changes" }).click();
  await expect(ownerPage.getByText("Profile saved")).toBeVisible();

  await ownerPage.goto("/acme");
  await expect(ownerPage.getByRole("link", { name: new RegExp(name) })).toBeVisible();

  await ownerPage.goto("/account");
  await expect(profile.getByLabel("Email")).toHaveValue(E2E_USERS.owner.email);
  await expect(profile.getByLabel("Email")).toBeDisabled();
  await expect(profile).toContainText("cannot be changed here yet");
  await expect(profile.getByLabel("Current password")).toHaveCount(0);

  await profile.getByLabel("Name").fill(E2E_USERS.owner.name);
  await profile.getByRole("button", { name: "Save changes" }).click();
  await expect(ownerPage.getByText("Profile saved")).toBeVisible();
});
