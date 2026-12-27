import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

const baseURL = "http://127.0.0.1:3187";
const server = base.webServer;
if (!server || Array.isArray(server)) throw Error("Expected one isolated test server");
export default defineConfig({
  testDir: "./perf",
  workers: 1,
  repeatEach: 3,
  timeout: 60000,
  use: { baseURL, viewport: { width: 1440, height: 900 }, actionTimeout: 10000 },
  webServer: {
    ...server,
    url: baseURL,
    command: "node scripts/serve-perf.mjs",
    env: { ...server.env, BETTER_AUTH_URL: baseURL },
  },
});
