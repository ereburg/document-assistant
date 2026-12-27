import { afterEach, expect, it } from "bun:test";
import { demoPolicy } from "./demo-mode";
import { enabledAuthProviders, socialProvidersConfig } from "../auth/providers";
import { getEnv, resetEnvCache } from "./env";
import { configuredOllamaBaseUrl } from "../llm/provider-endpoints";
import { platformConfigured } from "../llm/profiles";
const previous = new Map<string, string | undefined>();
function configure(values: Record<string, string>) {
  for (const [key, value] of Object.entries(values)) {
    if (!previous.has(key)) previous.set(key, process.env[key]);
    process.env[key] = value;
  }
  resetEnvCache();
}
afterEach(() => {
  for (const [key, value] of previous) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  previous.clear();
  resetEnvCache();
});
const demo = {
  DEMO_MODE: "true",
  DEMO_ALLOW_EMAIL_LOGIN: "false",
  DEMO_ALLOW_REGISTRATION: "false",
  DEMO_ALLOW_OAUTH: "false",
  DEMO_ALLOW_PERSONAL_KEYS: "false",
  DEMO_ALLOW_OPENROUTER: "false",
  DATABASE_URL: "postgres://test",
  OPENROUTER_API_KEY: "fixture",
  GITHUB_CLIENT_ID: "id",
  GITHUB_CLIENT_SECRET: "secret",
  GOOGLE_CLIENT_ID: "",
  OLLAMA_BASE_URL: "http://ollama:11434",
  EMBEDDING_PROVIDER: "openai-compatible",
};
it("isolates a public demo even when credentials are present", () => {
  configure(demo);
  expect(enabledAuthProviders()).toEqual({
    emailPassword: false,
    registration: false,
    github: false,
    google: false,
    demo: true,
  });
  expect(socialProvidersConfig()).toEqual({});
  expect(getEnv().EMBEDDING_PROVIDER).toBe("local");
  expect(configuredOllamaBaseUrl()).toBeNull();
  expect(platformConfigured()).toBe(false);
  expect(demoPolicy().personalKeys).toBe(false);
});
it("enables shared inference separately from personal credentials", () => {
  configure({ ...demo, DEMO_ALLOW_OPENROUTER: "true", DEMO_ALLOW_PERSONAL_KEYS: "true" });
  expect(platformConfigured()).toBe(true);
  expect(demoPolicy().personalKeys).toBe(false);
  configure({ DEMO_ALLOW_OAUTH: "true", OPENROUTER_API_KEY: "" });
  expect(platformConfigured()).toBe(false);
  expect(demoPolicy()).toMatchObject({
    github: true,
    google: false,
    personalKeys: true,
    registration: false,
  });
});
it("distinguishes login, registration and full installations", () => {
  configure({ ...demo, DEMO_ALLOW_EMAIL_LOGIN: "true" });
  expect(demoPolicy()).toMatchObject({ email: true, registration: false, personalKeys: false });
  configure({ DEMO_ALLOW_REGISTRATION: "true", DEMO_ALLOW_EMAIL_LOGIN: "false" });
  expect(demoPolicy()).toMatchObject({ email: true, registration: true });
  configure({ DEMO_MODE: "false" });
  expect(demoPolicy()).toMatchObject({
    email: true,
    registration: true,
    github: true,
    personalKeys: true,
    sharedOpenRouter: true,
  });
  configure({ DEMO_MODE: "typo" });
  expect(demoPolicy).toThrow("DEMO_MODE");
});
