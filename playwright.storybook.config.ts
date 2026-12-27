import { defineConfig } from "@playwright/test";
const baseURL = "http://127.0.0.1:6106";
export default defineConfig({
  testDir: "catalog-tests",
  outputDir: ".cache/catalog-results",
  workers: 3,
  fullyParallel: true,
  timeout: 20000,
  expect: { timeout: 4500 },
  use: { baseURL, actionTimeout: 4500 },
  webServer: {
    command: "vite preview --outDir .cache/storybook --host 127.0.0.1 --port 6106 --strictPort",
    url: baseURL + "/index.json",
    reuseExistingServer: false,
  },
});
