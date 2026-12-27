import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { GET as getDocument } from "./get-document";
import { GET as listDocuments } from "./list-documents";
import { GET as listChats } from "../chats/list-chats";
import { GET as getChat } from "../chats/get-chat";
import { GET as getUsage } from "../usage/get-usage";
import { POST as demoLogin } from "../auth/demo-login";
import { GET as listAuthProviders } from "../auth/list-providers";
import { ensureDatabase } from "@/server/db/bootstrap";
import { getDb } from "@/server/db/client";
import { chats, documents } from "@/server/db/schema";
import { getAuth } from "@/server/auth/auth";
import { resetEnvCache } from "@/server/config/env";

function cookieHeader(responseHeaders: Headers) {
  return responseHeaders
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .filter(Boolean)
    .join("; ");
}

async function signUp(email: string, name: string) {
  const auth = await getAuth();
  const { headers } = await auth.api.signUpEmail({
    returnHeaders: true,
    body: { email, password: "password1", name },
  });
  return cookieHeader(headers);
}

describe("user isolation and auth routes", () => {
  beforeAll(async () => {
    delete process.env.DATABASE_URL;
    process.env.DA_PGLITE_DIR = "memory://";
    process.env.EMBEDDING_PROVIDER = "local";
    process.env.BETTER_AUTH_SECRET = "buntest-better-auth-secret-32chars";
    process.env.BETTER_AUTH_URL = "http://local";
    resetEnvCache();
    await ensureDatabase();
  }, 60_000);

  afterAll(() => {
    resetEnvCache();
  });

  it("returns 401 for unauthenticated document, chat and usage reads", async () => {
    const documentsResponse = await listDocuments(new Request("http://local/api/documents"));
    const chatsResponse = await listChats(new Request("http://local/api/chats"));
    const usageResponse = await getUsage(new Request("http://local/api/usage"));
    expect(documentsResponse.status).toBe(401);
    expect(chatsResponse.status).toBe(401);
    expect(usageResponse.status).toBe(401);
  });

  it("hides another user's document and chat behind 404", async () => {
    const cookieA = await signUp("alice-isolation@example.com", "Alice");
    const cookieB = await signUp("bob-isolation@example.com", "Bob");
    const db = getDb();
    const documentId = crypto.randomUUID();
    const chatId = crypto.randomUUID();
    const alice = await (await getAuth()).api.getSession({ headers: new Headers({ cookie: cookieA }) });
    expect(alice?.user.id).toBeTruthy();
    await db.insert(documents).values({
      id: documentId,
      userId: alice!.user.id,
      isDemoCorpus: false,
      title: "alice-secret.md",
      mime: "text/markdown",
      sizeBytes: 12,
      status: "ready",
    });
    await db.insert(chats).values({
      id: chatId,
      externalId: "alice-chat",
      userId: alice!.user.id,
      title: "Секретный чат",
    });

    const own = await getDocument(
      new Request(`http://local/api/documents/${documentId}`, { headers: { cookie: cookieA } }),
      {
        params: Promise.resolve({ id: documentId }),
      },
    );
    expect(own.status).toBe(200);

    const foreign = await getDocument(
      new Request(`http://local/api/documents/${documentId}`, { headers: { cookie: cookieB } }),
      {
        params: Promise.resolve({ id: documentId }),
      },
    );
    expect(foreign.status).toBe(404);

    const listed = await listDocuments(
      new Request("http://local/api/documents", { headers: { cookie: cookieB } }),
    );
    const body = (await listed.json()) as { documents: Array<{ id: string; title: string }> };
    expect(body.documents.some((row) => row.id === documentId || row.title === "alice-secret.md")).toBe(
      false,
    );

    const foreignChat = await getChat(
      new Request("http://local/api/chats/alice-chat", { headers: { cookie: cookieB } }),
      {
        params: Promise.resolve({ id: "alice-chat" }),
      },
    );
    expect(foreignChat.status).toBe(404);

    await db.delete(documents).where(eq(documents.id, documentId));
    await db.delete(chats).where(eq(chats.id, chatId));
  });

  it("signs into the demo account without exposing a password", async () => {
    const response = await demoLogin(new Request("http://local/api/auth/demo", { method: "POST" }));
    expect(response.status).toBe(200);
    const body = (await response.json()) as { ok: boolean; user: { email: string; isDemo: boolean } };
    expect(body.ok).toBe(true);
    expect(body.user.isDemo).toBe(true);
    expect(JSON.stringify(body)).not.toMatch(/password/i);
    expect(response.headers.getSetCookie().length).toBeGreaterThan(0);
  });

  it("lists enabled auth providers without secrets", async () => {
    const response = await listAuthProviders(new Request("http://local/api/auth/providers"));
    expect(response.status).toBe(200);
    const body = (await response.json()) as Record<string, unknown>;
    expect(body).toMatchObject({ emailPassword: true, demo: true });
    expect(JSON.stringify(body)).not.toMatch(/SECRET|CLIENT_SECRET/i);
  });
});
