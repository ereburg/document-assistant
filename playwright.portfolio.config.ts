import { defineConfig } from "@playwright/test";
import perf from "./playwright.perf.config";

export default defineConfig({
  ...perf,
  testDir: "./e2e",
  testMatch: "portfolio.record.ts",
  outputDir: "test-results/portfolio-run",
  repeatEach: 1,
  timeout: 90000,
  use: { ...perf.use, locale: "ru-RU", colorScheme: "light" },
});
