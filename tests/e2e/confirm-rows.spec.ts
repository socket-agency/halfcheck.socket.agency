import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { stamp } from "./helpers";
import { seedProjectInvite } from "./invites";

interface ConfirmedAction {
  within: Locator;
  trigger: string;
  confirm: string;
  keep?: string;
  menuItem?: string;
}

async function keepsFocusUntilDecided(page: Page, { within, trigger, confirm, keep = "Keep", menuItem }: ConfirmedAction) {
  const opener = within.getByRole("button", { name: trigger, exact: true });
  const safeChoice = within.getByRole("button", { name: keep, exact: true });
  const confirmButton = within.getByRole("group").getByRole("button", { name: confirm, exact: true });

  const open = async () => {
    await page.keyboard.press("Enter");
    if (menuItem) await page.getByRole("menuitem", { name: menuItem }).press("Enter");
  };

  await opener.focus();
  await open();
  await expect(safeChoice).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(opener).toBeFocused();

  await open();
  await expect(safeChoice).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(opener).toBeFocused();

  const refuse = "**/api/**";
  await page.route(refuse, (route) =>
    route.request().method() === "DELETE" ? route.fulfill({ status: 500, json: { error: "Refused for the test" } }) : route.fallback(),
  );
  await open();
  await expect(safeChoice).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(confirmButton).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Refused for the test")).toBeVisible();
  await expect(confirmButton).toBeFocused();
  await page.unroute(refuse);
}

test("the keyboard keeps its place while a member is removed", async ({ ownerPage }) => {
  await ownerPage.goto("/acme/mobile-app/members");
  const row = ownerPage.getByRole("main").getByRole("listitem").filter({ has: ownerPage.getByRole("button", { name: "Remove", exact: true, disabled: false }) }).first();
  await expect(row).toBeVisible();
  await keepsFocusUntilDecided(ownerPage, { within: row, trigger: "Remove", confirm: "Remove" });
});

test("the keyboard keeps its place while an invite is cancelled", async ({ ownerPage }) => {
  const email = `focus-${stamp()}@example.com`;
  await seedProjectInvite({ email, agencySlug: "acme", projectSlug: "mobile-app", role: "client" });
  await ownerPage.goto("/acme/mobile-app/members");
  const row = ownerPage.getByRole("region", { name: "Pending invites" }).getByRole("listitem").filter({ hasText: email });
  await keepsFocusUntilDecided(ownerPage, { within: row, trigger: `Cancel invite to ${email}`, confirm: "Cancel invite" });
  await ownerPage.keyboard.press("Enter");
  await expect(row).toHaveCount(0);
  await expect(ownerPage.getByRole("button", { name: "Add member" })).toBeFocused();
});

test("the keyboard keeps its place while a repository is removed", async ({ ownerPage }) => {
  const name = `Focus ${stamp()}`;
  await ownerPage.request.post("/api/acme/mobile-app/repositories", { data: { name } });
  await ownerPage.goto("/acme/mobile-app/settings");
  const section = ownerPage.getByRole("region", { name: "Repositories" });
  const row = section.getByRole("listitem").filter({ hasText: name });
  await keepsFocusUntilDecided(ownerPage, { within: row, trigger: `Remove ${name}`, confirm: "Remove" });
  await ownerPage.keyboard.press("Enter");
  await expect(row).toHaveCount(0);
  await expect(section.getByRole("button", { name: /^Add (a|the first) repository$/ })).toBeFocused();
});

test("the keyboard keeps its place while a feature is removed", async ({ ownerPage }) => {
  const name = `Focus ${stamp()}`;
  await ownerPage.request.post("/api/acme/mobile-app/features", { data: { name } });
  await ownerPage.goto("/acme/mobile-app");
  await ownerPage.getByRole("radio", { name: "By feature" }).click();
  const row = ownerPage.getByRole("region", { name });
  await keepsFocusUntilDecided(ownerPage, { within: row.locator("> div").first(), trigger: `Manage ${name}`, menuItem: "Remove", confirm: "Remove" });
  await ownerPage.keyboard.press("Enter");
  await expect(row).toHaveCount(0);
  await expect(ownerPage.getByRole("button", { name: "New feature" })).toBeFocused();
});

test("the keyboard keeps its place while an API key is revoked", async ({ ownerPage }) => {
  const name = `Focus key ${stamp()}`;
  await ownerPage.request.post("/api/acme/api-keys", { data: { name } });
  await ownerPage.goto("/acme/api-keys");
  const row = ownerPage.getByRole("main").getByRole("listitem").filter({ hasText: name });
  await keepsFocusUntilDecided(ownerPage, { within: row, trigger: "Revoke", confirm: "Revoke" });
  await ownerPage.keyboard.press("Enter");
  await expect(row).toHaveCount(0);
  await expect(ownerPage.getByRole("button", { name: "New key" })).toBeFocused();
});

test("the keyboard keeps its place while a task is deleted, and Escape leaves the task open", async ({ ownerPage }) => {
  const created = await ownerPage.request.post("/api/acme/mobile-app/tasks", { data: { title: `Focus task ${stamp()}` } });
  const { task } = await created.json();
  await ownerPage.goto(`/acme/mobile-app/tasks/${task.id}`);
  const dialog = ownerPage.getByRole("dialog");
  await keepsFocusUntilDecided(ownerPage, { within: dialog, trigger: "Delete task", confirm: "Delete", keep: "Keep it" });
  await ownerPage.keyboard.press("Enter");
  await expect(dialog).toHaveCount(0);
});

test("the keyboard keeps its place while a chat is deleted, and Escape leaves the assistant open", async ({ ownerPage }) => {
  const now = new Date().toISOString();
  const conversation = { id: "7b0f6f0e-8f0a-4d6e-9a53-0d6d3a1c2b11", title: "Saved chat", createdAt: now, updatedAt: now };
  await ownerPage.route("**/api/acme/conversations", (route) => route.fulfill({ json: { conversations: [conversation] } }));
  await ownerPage.route(`**/api/acme/conversations/${conversation.id}/messages`, (route) => route.fulfill({ json: { messages: [] } }));
  await ownerPage.route(`**/api/acme/conversations/${conversation.id}`, (route) => route.fulfill({ json: { ok: true } }));
  await ownerPage.goto("/acme");
  await ownerPage.getByRole("button", { name: "Open assistant" }).click();
  const sheet = ownerPage.getByRole("dialog", { name: "Assistant" });
  await sheet.getByRole("button", { name: "Previous chats" }).click();
  await ownerPage.getByRole("menuitem", { name: /^Saved chat/ }).click();
  await keepsFocusUntilDecided(ownerPage, { within: sheet, trigger: "Delete chat", confirm: "Delete" });
  await ownerPage.keyboard.press("Enter");
  await expect(ownerPage.getByText("Chat deleted")).toBeVisible();
  await expect(sheet.getByLabel("Message")).toBeFocused();
});
