import { defineConfig } from "@playwright/test";
const baseURL = "http://127.0.0.1:6174";
export default defineConfig({
  testDir: ".",
  testMatch: "**/*.pw.ts",
  timeout: 90000,
  expect: { timeout: 20000 },
  use: { baseURL },
  projects: [
    { name: "chromium", use: { browserName: "chromium" } },
    { name: "firefox", testMatch: "**/acceptance.pw.ts", use: { browserName: "firefox" } },
    { name: "webkit", testMatch: "**/acceptance.pw.ts", use: { browserName: "webkit" } },
  ],
  workers: 1,
  outputDir: "../../.cache/browser-results",
  webServer: { command: "bun run preview:browser", cwd: "../..", url: baseURL },
});
