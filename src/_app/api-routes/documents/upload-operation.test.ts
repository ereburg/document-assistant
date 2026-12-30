import { expect, it } from "bun:test";
import { getAuth } from "@/server/auth/auth";
import { resetEnvCache } from "@/server/config/env";
import { getDb } from "@/server/db/client";
import { documents } from "@/server/db/schema";
import { MAX_SESSION_DOCUMENTS } from "@/server/documents/limits";
import { storedDocumentCount } from "@/server/documents/stored-count";
import { enqueueDocument } from "@/server/ingest/queue";
import { POST as login } from "../auth/demo-login";
import { POST as upload } from "./upload-document";

it("a guest can confirm the final occupied slot without opening a new upload", async () => {
  const saved = { ...process.env };
  try {
    process.env.DEMO_MODE = "true";
    process.env.EMBEDDING_PROVIDER = "local";
    process.env.BETTER_AUTH_SECRET = "buntest-better-auth-secret-32chars";
    process.env.BETTER_AUTH_URL = "http://local";
    resetEnvCache();
    const response = await login(new Request("http://local/api/auth/demo", { method: "POST" }));
    expect(response.status).toBe(200);
    const cookie = response.headers
      .getSetCookie()
      .map((entry) => entry.split(";")[0])
      .join("; ");
    const session = await (await getAuth()).api.getSession({ headers: new Headers({ cookie }) });
    const userId = session!.user.id;
    const title = "check.md";
    const mime = "text/markdown";
    const input = "# Проверка\n\nНомер 214.";
    const operation = crypto.randomUUID();
    const id = crypto.randomUUID();
    await enqueueDocument(
      { id, userId, title, mime, uploadOperationId: operation },
      new TextEncoder().encode(input),
    );
    await getDb()
      .insert(documents)
      .values(
        Array.from({ length: MAX_SESSION_DOCUMENTS - 1 }, () => ({
          userId,
          title,
          mime,
          sizeBytes: 1,
          status: "ready",
        })),
      );
    const post = (key: string, text: string) => {
      const body = new FormData();
      body.set("file", new File([text], title, { type: mime }));
      return upload(
        new Request("http://local/api/documents", {
          method: "POST",
          headers: { cookie, "Idempotency-Key": key, "X-Workspace-Owner": userId },
          body,
        }),
      );
    };
    const existing = await post(operation, input);
    expect(existing.status).toBe(200);
    expect(await existing.json()).toMatchObject({ id });
    expect((await post(operation, input.replace("214", "517"))).status).toBe(409);
    expect((await post(crypto.randomUUID(), input)).status).toBe(429);
    expect(await storedDocumentCount(userId)).toBe(MAX_SESSION_DOCUMENTS);
  } finally {
    for (const key of ["DEMO_MODE", "EMBEDDING_PROVIDER", "BETTER_AUTH_SECRET", "BETTER_AUTH_URL"]) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
    resetEnvCache();
  }
}, 60_000);
