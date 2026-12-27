import { expect, test } from "./fixtures";
import { FIXTURE_USERS } from "@/db/fixtures";

test("the owner adds an existing account to the agency and removes it again", async ({ ownerPage }) => {
  await ownerPage.goto("/acme/members");
  await ownerPage.getByRole("button", { name: "Add member" }).click();
  const dialog = ownerPage.getByRole("dialog");
  await dialog.getByLabel("Email").fill(FIXTURE_USERS.bob.email);
  await dialog.getByRole("button", { name: "Add member" }).click();
  const row = ownerPage.getByRole("main").getByRole("listitem").filter({ hasText: FIXTURE_USERS.bob.email });
  await expect(row).toBeVisible();

  await row.getByRole("button", { name: "Remove" }).click();
  await row.getByRole("group").getByRole("button", { name: "Remove" }).click();
  await expect(row).toHaveCount(0);
});
