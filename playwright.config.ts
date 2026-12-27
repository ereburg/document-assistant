import { defineConfig, devices } from "@playwright/test";

const publicDemo = process.env.TEST_PUBLIC_DEMO === "1";
const baseURL = "http://127.0.0.1:3186";

export default defineConfig({
  testDir: "e2e",
  ...(publicDemo ? { testMatch: "**/public-demo.spec.ts" } : { testIgnore: "**/public-demo.spec.ts" }),
  snapshotPathTemplate:
    process.platform === "linux"
      ? "{testDir}/snapshots/linux/{testFilePath}/{arg}{ext}"
      : "{testDir}/snapshots/{testFilePath}/{arg}{ext}",
  expect: { timeout: 8000, toHaveScreenshot: { animations: "disabled", maxDiffPixelRatio: 0.012 } },
  timeout: 90_000,
  use: {
    ...devices["Desktop Chrome"],
    baseURL,
    actionTimeout: 15000,
  },
  webServer: {
    command: "node node_modules/next/dist/bin/next dev -H 127.0.0.1 -p 3186",
    url: baseURL,
    reuseExistingServer: false,
    timeout: 180_000,
    env: {
      DATABASE_URL: "",
      FREE_RPM_LIMIT: "200",
      FREE_RPD_LIMIT: "500",
      CONTEXT_LOCAL_QWEN: "1",
      OPENAI_COMPATIBLE_BASE_URL: "http://127.0.0.1:39117/v1",
      OPENAI_COMPATIBLE_MODEL: "fixture",
      LEAD_WEBHOOK_URL: "http://127.0.0.1:39117/crm",
      DEMO_MODE: String(publicDemo),
      DEMO_ALLOW_REGISTRATION: "false",
      DEMO_ALLOW_EMAIL_LOGIN: "false",
      DEMO_ALLOW_OAUTH: "false",
      DEMO_ALLOW_PERSONAL_KEYS: "false",
      DEMO_ALLOW_OPENROUTER: "false",
      GITHUB_CLIENT_ID: publicDemo ? "fixture" : "",
      GITHUB_CLIENT_SECRET: publicDemo ? "fixture" : "",
      GOOGLE_CLIENT_ID: "",
      GOOGLE_CLIENT_SECRET: "",
      OPENROUTER_API_KEY: publicDemo ? "fixture" : "",
      DEMO_RPM_LIMIT: "100",
      UPLOAD_RPD_LIMIT: "100",
      EMBEDDING_PROVIDER: "local",
      BETTER_AUTH_SECRET: "playwright-better-auth-secret-32ch",
      BETTER_AUTH_URL: "http://127.0.0.1:3186",
      DA_PGLITE_DIR: "memory://",
      UPLOADS_DIR: `/tmp/da-playwright-uploads-${process.pid}`,
    },
  },
});
