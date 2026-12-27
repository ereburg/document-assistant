import { afterEach, describe, expect, it } from "bun:test";
import { enabledAuthProviders } from "./providers";

const keys = [
  "GITHUB_CLIENT_ID",
  "GITHUB_CLIENT_SECRET",
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
] as const;
const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));

afterEach(() => {
  for (const key of keys) {
    if (previous[key] === undefined) delete process.env[key];
    else process.env[key] = previous[key];
  }
});

describe("enabledAuthProviders", () => {
  it("hides social providers when env vars are missing", () => {
    for (const key of keys) delete process.env[key];
    expect(enabledAuthProviders()).toEqual({
      emailPassword: true,
      registration: true,
      github: false,
      google: false,
      demo: true,
    });
  });

  it("enables a social provider only when both credentials are set", () => {
    process.env.GITHUB_CLIENT_ID = "github-id";
    process.env.GITHUB_CLIENT_SECRET = "github-secret";
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
    expect(enabledAuthProviders()).toMatchObject({ github: true, google: false });
  });
});
