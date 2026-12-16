import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("deploy files", () => {
  it("does not ship a usable postgres password or publish the database port", () => {
    const compose = readFileSync("docker-compose.yml", "utf8");
    const example = readFileSync(".env.example", "utf8");
    expect(compose).not.toContain("assistant:assistant");
    expect(compose).not.toContain("POSTGRES_PASSWORD: assistant");
    expect(compose).not.toMatch(/["']\d+:5432["']/);
    expect(compose).toContain("${POSTGRES_PASSWORD:?");
    expect(example).not.toContain("assistant:assistant");
    expect(example).toContain("SESSION_SECRET=");
  });
});
