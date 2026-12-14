import { defineConfig, devices } from "@playwright/test";

const baseURL = "http://127.0.0.1:3000";

export default defineConfig({
  testDir: "e2e",
  timeout: 90_000,
  use: {
    ...devices["Desktop Chrome"],
    baseURL,
  },
  webServer: process.env.DATABASE_URL
    ? {
        command: "npm run dev",
        url: baseURL,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
      }
    : undefined,
});
