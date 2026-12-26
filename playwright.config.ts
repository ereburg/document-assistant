import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.PLAYWRIGHT_BASE_URL || "http://127.0.0.1:3000";

export default defineConfig({
  testDir: "e2e",
  snapshotPathTemplate:
    process.platform === "linux"
      ? "{testDir}/snapshots/linux/{testFilePath}/{arg}{ext}"
      : "{testDir}/snapshots/{testFilePath}/{arg}{ext}",
  expect: { toHaveScreenshot: { animations: "disabled", maxDiffPixelRatio: 0.012 } },
  timeout: 90_000,
  use: {
    ...devices["Desktop Chrome"],
    baseURL,
  },
  webServer: !process.env.PLAYWRIGHT_BASE_URL
    ? {
        command: "bun run dev",
        env: { DATABASE_URL: process.env.DATABASE_URL ?? "" },
        url: baseURL,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
      }
    : undefined,
});
