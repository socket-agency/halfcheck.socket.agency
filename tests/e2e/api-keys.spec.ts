import { expect, test } from "./fixtures";
import { stamp } from "./helpers";

test("a key is shown once, works against the MCP endpoint, and can be revoked", async ({ ownerPage, request }) => {
  const name = `E2E key ${stamp()}`;
  await ownerPage.goto("/acme/api-keys");
  await expect(ownerPage).toHaveTitle(/Halfcheck/);
  await expect(ownerPage.locator("pre")).toContainText(`"halfcheck": {`);
  await expect(ownerPage.getByRole("heading", { name: "Comments in a Claude Code session" })).toBeVisible();
  await expect(ownerPage.getByText("agent/claude-code/README.md")).toBeVisible();
  await ownerPage.getByRole("button", { name: "New key" }).click();
  const dialog = ownerPage.getByRole("dialog");
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByRole("button", { name: "Create key" }).click();
  const secret = await dialog.getByLabel("Key", { exact: true }).inputValue();
  expect(secret.length).toBeGreaterThan(20);
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(ownerPage.getByRole("main").getByRole("listitem").filter({ hasText: name })).toBeVisible();

  const response = await request.post("/api/mcp", {
    headers: { authorization: `Bearer ${secret}`, accept: "application/json, text/event-stream" },
    data: { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} },
  });
  expect(response.ok()).toBe(true);
  expect(await response.text()).toContain("list_tasks");

  const row = ownerPage.getByRole("main").getByRole("listitem").filter({ hasText: name });
  await row.getByRole("button", { name: "Revoke" }).click();
  await row.getByRole("group").getByRole("button", { name: "Revoke" }).click();
  await expect(row).toHaveCount(0);

  const revoked = await request.post("/api/mcp", {
    headers: { authorization: `Bearer ${secret}`, accept: "application/json, text/event-stream" },
    data: { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} },
  });
  expect(revoked.status()).toBe(401);
});
