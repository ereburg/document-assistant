import { defineConfig, devices } from "@playwright/test";

const baseURL = "http://127.0.0.1:3000";

export default defineConfig({
  testDir: "e2e",
  timeout: 90_000,
  use: {
    ...devices["Desktop Chrome"],
    baseURL,
  },
  webServer: {
    command: "npm run dev",
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    env: {
      EMBEDDING_PROVIDER: "local",
      BETTER_AUTH_SECRET: "playwright-better-auth-secret-32ch",
      BETTER_AUTH_URL: "http://127.0.0.1:3000",
      DA_PGLITE_DIR: `/tmp/da-playwright-pglite-${process.pid}`,
      UPLOADS_DIR: `/tmp/da-playwright-uploads-${process.pid}`,
    },
  },
});
