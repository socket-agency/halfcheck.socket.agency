import { defineConfig, devices } from "@playwright/test";
import { config as loadEnv } from "dotenv";

// Local runs read .env.local; CI injects the variables directly.
loadEnv({ path: ".env.local" });

const PORT = 3100;
const baseURL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "tests/e2e",
  // One shared Neon branch per run: specs must not race each other.
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    trace: "retain-on-failure",
  },
  globalSetup: "./tests/e2e/global-setup.ts",
  projects: [
    { name: "auth", testMatch: /auth\.setup\.ts/ },
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
      dependencies: ["auth"],
    },
  ],
  webServer: {
    // A production build exercises the real proxy and avoids dev-compile timeouts.
    command: `bun run build && bun run start --port ${PORT}`,
    url: baseURL,
    timeout: 240_000,
    reuseExistingServer: !process.env.CI,
    env: {
      DATABASE_URL: process.env.DATABASE_URL_TEST ?? "",
      NEXT_PUBLIC_APP_URL: baseURL,
      RESEND_API_KEY: "",
      MAIL_FROM: "",
      CHANGE_FEED: "memory",
    },
  },
});
