import { readFileSync } from "node:fs";
import { describe, expect, it } from "bun:test";

describe("deploy files", () => {
  it("does not ship a usable postgres password or publish the database port", () => {
    const compose = readFileSync("docker-compose.yml", "utf8");
    const example = readFileSync(".env.example", "utf8");
    expect(compose).not.toContain("assistant:assistant");
    expect(compose).not.toContain("POSTGRES_PASSWORD: assistant");
    expect(compose).not.toMatch(/["']\d+:5432["']/);
    expect(compose).toContain("${POSTGRES_PASSWORD:?");
    expect(example).not.toContain("assistant:assistant");
    expect(example).toContain("BETTER_AUTH_SECRET=");
    expect(example).toContain("GITHUB_CLIENT_ID=");
    expect(example).toContain("GOOGLE_CLIENT_ID=");
    expect(example).not.toMatch(/^LEAD_WEBHOOK_URL=https?:\/\//m);
    expect(compose).toContain("127.0.0.1:11434:11434");
    expect(compose).not.toMatch(/["']11434:11434["']/);
  });
});
