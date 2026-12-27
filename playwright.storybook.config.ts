import { defineConfig } from "@playwright/test";
const baseURL = "http://127.0.0.1:6106/catalog/";
export default defineConfig({
  testDir: "catalog-tests",
  outputDir: ".cache/catalog-results",
  workers: 3,
  fullyParallel: true,
  timeout: 20000,
  expect: { timeout: 4500 },
  use: { baseURL, actionTimeout: 4500 },
  webServer: {
    command: "bun run preview:storybook",
    url: baseURL + "index.json",
    reuseExistingServer: false,
  },
});
