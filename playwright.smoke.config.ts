import { defineConfig } from "@playwright/test";
import perf from "./playwright.perf.config";
const server = perf.webServer;
if (!server || Array.isArray(server)) throw Error("Expected one standalone server");
const baseURL = "https://127.0.0.1:3188";
export default defineConfig({
  testDir: "smoke",
  workers: 1,
  timeout: 90000,
  expect: { timeout: 15000 },
  use: { baseURL, ignoreHTTPSErrors: true, actionTimeout: 15000 },
  projects: (["chromium", "firefox", "webkit"] as const).map((browserName) => ({
    name: browserName,
    testIgnore: browserName === "chromium" ? [] : ["**/load.spec.ts"],
    use: {
      browserName,
      launchOptions:
        browserName === "firefox" && process.platform === "darwin"
          ? {
              env: { ...process.env, CFFIXED_USER_HOME: process.cwd() + "/.cache/smoke-home" } as Record<
                string,
                string
              >,
            }
          : {},
    },
  })),
  webServer: {
    ...server,
    command: "node scripts/serve-smoke.mjs",
    url: baseURL + "/api/ready",
    ignoreHTTPSErrors: true,
    env: { ...server.env, BETTER_AUTH_URL: baseURL, MAX_UPLOAD_BYTES: "1048576", UPLOAD_RPD_LIMIT: "4" },
  },
});
