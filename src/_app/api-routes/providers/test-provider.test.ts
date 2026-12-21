import http from "node:http";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resetVisitorBudgets } from "@/server/session/visitor-budget";

vi.mock("@/server/auth/require-session", () => ({
  getSessionUser: async () => ({
    id: "user-probe",
    name: "Probe",
    email: "probe@example.com",
    emailVerified: true,
    isDemo: false,
    role: "user",
  }),
}));

const { POST: postProbe } = await import("./test-provider");

afterEach(() => {
  resetVisitorBudgets();
});

async function listenFakeProvider() {
  const hits: string[] = [];
  const server = http.createServer((request, response) => {
    hits.push(request.url ?? "");
    response.setHeader("content-type", "application/json");
    response.end(JSON.stringify({ models: [{ name: "stolen" }] }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("fake provider did not bind");
  return {
    baseURL: `http://127.0.0.1:${address.port}/v1`,
    hits,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  };
}

describe("POST /api/providers/test", () => {
  it("ignores a visitor Ollama URL posted to the probe route", async () => {
    const previousUrl = process.env.OLLAMA_BASE_URL;
    const previousHosted = process.env.CURSOR_APP_ID;
    delete process.env.OLLAMA_BASE_URL;
    delete process.env.CURSOR_APP_ID;
    const fake = await listenFakeProvider();
    try {
      const response = await postProbe(
        new Request("http://local/api/providers/test", {
          method: "POST",
          headers: { "content-type": "application/json", "x-real-ip": "203.0.113.40" },
          body: JSON.stringify({
            provider: "ollama",
            settings: { ollama: { baseURL: fake.baseURL, model: "qwen2.5:7b" } },
          }),
        }),
      );
      expect(response.status).toBe(200);
      expect(fake.hits).toEqual([]);
    } finally {
      if (previousUrl === undefined) delete process.env.OLLAMA_BASE_URL;
      else process.env.OLLAMA_BASE_URL = previousUrl;
      if (previousHosted === undefined) delete process.env.CURSOR_APP_ID;
      else process.env.CURSOR_APP_ID = previousHosted;
      await fake.close();
    }
  });

  it("rate-limits the probe route per address", async () => {
    const headers = { "content-type": "application/json", "x-real-ip": "203.0.113.41" };
    const body = JSON.stringify({ provider: "demo", settings: {} });
    for (let index = 0; index < 8; index += 1) {
      const response = await postProbe(new Request("http://local/api/providers/test", { method: "POST", headers, body }));
      expect(response.status).toBe(200);
    }
    const blocked = await postProbe(new Request("http://local/api/providers/test", { method: "POST", headers, body }));
    expect(blocked.status).toBe(429);
  });
});
