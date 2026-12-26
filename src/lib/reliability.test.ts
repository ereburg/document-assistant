import { afterEach, expect, it, vi } from "bun:test";
import { newSession, sessionOwner } from "./session-token";
import { BodyTooLarge, boundedBody } from "./body";
import { getEnv, resetEnvCache } from "./env";
import { POST } from "@/app/api/chat/route";

afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvCache();
});

it("only accepts intact server-issued sessions", () => {
  vi.stubEnv("SESSION_SECRET", "s".repeat(32));
  const token = newSession();
  expect(sessionOwner(token)).toBe(token.split(".")[0]);
  expect(sessionOwner(newSession())).not.toBe(sessionOwner(token));
  expect(sessionOwner("demo")).toBeNull();
  expect(sessionOwner(token.split(".")[0])).toBeNull();
  expect(sessionOwner(token.slice(0, -1) + (token.endsWith("a") ? "b" : "a"))).toBeNull();
});

it("caps actual body bytes without a size header", async () => {
  const request = new Request("http://localhost", { method: "POST", body: "абв" });
  await expect(boundedBody(request, 5)).rejects.toBeInstanceOf(BodyTooLarge);
});

it.each(["EMBED_BATCH_SIZE", "CHUNK_SIZE", "MAX_UPLOAD_BYTES", "RETRIEVAL_TOP_K"])(
  "rejects zero %s",
  (key) => {
    vi.stubEnv("DATABASE_URL", "postgres://localhost/test");
    vi.stubEnv(key, "0");
    expect(getEnv).toThrow(key);
  },
);

it.each(["null", '{"id":"c","messages":[{"role":"user"}]}', '{"id":"c","messages":[null]}'])(
  "rejects bad chat input %s",
  async (body) => {
    const response = await POST(new Request("http://localhost/api/chat", { method: "POST", body }));
    expect(response.status).toBe(400);
  },
);
