import { expect, test } from "@playwright/test";
import { E2E_USERS } from "./users";

test("an unauthenticated visitor is sent to login and brought back afterwards", async ({ page }) => {
  await page.goto("/acme");
  await expect(page).toHaveURL(/\/login\?next=%2Facme$/);
  await expect(page.getByRole("combobox")).toHaveCount(0);

  await page.getByLabel("Email").fill(E2E_USERS.owner.email);
  await page.getByLabel("Password").fill(E2E_USERS.owner.password);
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(page).toHaveURL(/\/acme$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Acme Agency");
});

test("the login page shows the product's name", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByText("halfcheck", { exact: true }).filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByText("halfcheck.socket.agency", { exact: true })).toBeVisible();
});

test("a wrong password keeps the visitor on the form with an error", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(E2E_USERS.owner.email);
  await page.getByLabel("Password").fill("not-the-password");
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(page.locator("form").getByRole("alert")).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
});

test("unauthenticated API calls get a 401 JSON body, not a redirect", async ({ request }) => {
  const response = await request.get("/api/acme/projects", { maxRedirects: 0 });
  expect(response.status()).toBe(401);
  expect(await response.json()).toMatchObject({ error: expect.any(String) });
});
