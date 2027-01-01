import { expect, test } from "./fixtures";
import { stamp } from "./helpers";

test("a client only sees their own projects and never the agency pages", async ({ clientPage }) => {
  await clientPage.goto("/");
  await expect(clientPage).toHaveURL(/\/agencies$/);
  await expect(clientPage.getByRole("link", { name: /Acme Agency/ })).toBeVisible();
  await expect(clientPage.getByRole("link", { name: /Pixel Studio/ })).toBeVisible();

  await clientPage.goto("/acme");
  await expect(clientPage).toHaveURL(/\/acme\/website-redesign$/);
  const nav = clientPage.getByRole("navigation", { name: "Agency" });
  await expect(nav.getByRole("link", { name: "Dashboard" })).toHaveCount(0);
  await expect(nav.getByRole("link", { name: "All tasks" })).toHaveCount(0);
  await expect(nav.getByText("Client", { exact: true })).toBeVisible();

  await clientPage.goto("/acme/members");
  await expect(clientPage.getByRole("heading", { name: "Not available to you" })).toBeVisible();
  await clientPage.goto("/acme/mobile-app");
  await expect(clientPage.getByRole("heading", { name: "Nothing here" })).toBeVisible();
});

test("a client cannot drag or change status, and creates tasks in the backlog only", async ({ clientPage }) => {
  await clientPage.goto("/acme/website-redesign");
  await expect(clientPage.getByRole("button", { name: /^(Drag|Move) / })).toHaveCount(0);

  const title = `Client idea ${stamp()}`;
  await clientPage.getByRole("button", { name: "New task", exact: true }).click();
  await expect(clientPage.getByRole("dialog").getByText("Backlog", { exact: true })).toBeVisible();
  await expect(clientPage.getByRole("dialog").getByRole("combobox", { name: "Status" })).toHaveCount(0);
  await clientPage.getByLabel("Task title").fill(title);
  await clientPage.getByRole("button", { name: "Create", exact: true }).click();

  const dialog = clientPage.getByRole("dialog");
  await expect(dialog).toContainText(title);
  await expect(dialog.getByPlaceholder("What is this about? Markdown works.")).toBeFocused();
  await expect(dialog.getByRole("combobox", { name: "Status" })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: /^Move to / })).toHaveCount(0);
  await expect(dialog.getByText("Backlog", { exact: true })).toBeVisible();

  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(clientPage.getByRole("region", { name: "Backlog" }).getByText(title)).toBeVisible();
});
