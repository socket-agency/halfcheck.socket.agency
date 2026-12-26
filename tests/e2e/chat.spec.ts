import { expect, test } from "./fixtures";

test("the assistant opens as a sheet that knows which project is on screen", async ({ ownerPage }) => {
  await ownerPage.goto("/acme/website-redesign");
  await ownerPage.getByRole("button", { name: "Open assistant" }).click();
  const sheet = ownerPage.getByRole("dialog", { name: "Assistant" });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByText("Website Redesign", { exact: true })).toBeVisible();
  await expect(sheet.getByLabel("Message")).toBeVisible();
  await ownerPage.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
});

test("@external a question gets a streamed answer, and the browser only ever sends the newest message", async ({ ownerPage }) => {
  await ownerPage.goto("/acme");
  const bodies: unknown[] = [];
  ownerPage.on("request", (request) => {
    if (request.url().endsWith("/api/chat") && request.method() === "POST") bodies.push(request.postDataJSON());
  });
  await ownerPage.getByRole("button", { name: "Open assistant" }).click();
  const sheet = ownerPage.getByRole("dialog", { name: "Assistant" });
  await sheet.getByLabel("Message").fill("How many tasks are overdue across the agency?");
  await ownerPage.keyboard.press("Enter");
  await expect(sheet.getByRole("list").getByRole("listitem")).toHaveCount(2, { timeout: 60_000 });
  await expect(sheet.getByRole("button", { name: "Stop" })).toBeHidden({ timeout: 60_000 });
  await expect(sheet.getByRole("alert")).toHaveCount(0);
  await expect(sheet.getByRole("list").getByRole("listitem").last()).toContainText(/\w{3,}/);
  expect(bodies).toHaveLength(1);
  expect(bodies[0]).toMatchObject({ agencySlug: "acme", message: { role: "user" } });
  expect(bodies[0]).not.toHaveProperty("messages");
});
