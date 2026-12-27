import { defineConfig } from "@playwright/test";
import perf from "./playwright.perf.config";

const server = perf.webServer;
if (!server || Array.isArray(server)) throw Error("Expected an isolated portfolio server");

export default defineConfig({
  ...perf,
  webServer: {
    ...server,
    env: {
      ...server.env,
      CONTEXT_LOCAL_QWEN: "0",
      OPENAI_COMPATIBLE_BASE_URL: "",
      OPENAI_COMPATIBLE_MODEL: "",
      OPENROUTER_API_KEY: "portfolio-fixture",
      DEMO_MODE: "true",
      DEMO_ALLOW_OPENROUTER: "true",
    },
  },
  testDir: "./e2e",
  testMatch: "portfolio.record.ts",
  outputDir: "test-results/portfolio-run",
  repeatEach: 1,
  timeout: 125000,
  use: { ...perf.use, locale: "ru-RU", colorScheme: "light" },
});
