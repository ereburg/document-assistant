import { beforeAll, describe, expect, it } from "bun:test";
import { POST as postChat } from "./chat/post-chat";
import { GET as getChat } from "./chats/get-chat";
import { GET as listChats } from "./chats/list-chats";
import { DELETE as deleteDocument } from "./documents/delete-document";
import { GET as getDocument } from "./documents/get-document";
import { GET as listDocuments } from "./documents/list-documents";
import { POST as retryDocument } from "./documents/retry-document";
import { POST as uploadDocument } from "./documents/upload-document";
import { GET as listProviders } from "./providers/list-providers";
import { POST as testProvider } from "./providers/test-provider";
import { GET as getSettings } from "./settings/providers";
import { GET as getUsage } from "./usage/get-usage";
import { ensureDatabase } from "@/server/db/bootstrap";
import { resetEnvCache } from "@/server/config/env";

const documentId = "11111111-1111-4111-8111-111111111111";

describe("protected API route guards", () => {
  beforeAll(async () => {
    delete process.env.DATABASE_URL;
    process.env.DA_PGLITE_DIR = "memory://";
    process.env.EMBEDDING_PROVIDER = "local";
    process.env.BETTER_AUTH_SECRET = "buntest-better-auth-secret-32chars";
    process.env.BETTER_AUTH_URL = "http://local";
    resetEnvCache();
    await ensureDatabase();
  }, 60_000);

  it("returns 401 for every protected API route when unauthenticated", async () => {
    const responses = await Promise.all([
      listDocuments(new Request("http://local/api/documents")),
      uploadDocument(new Request("http://local/api/documents", { method: "POST" })),
      getDocument(new Request(`http://local/api/documents/${documentId}`), {
        params: Promise.resolve({ id: documentId }),
      }),
      deleteDocument(new Request(`http://local/api/documents/${documentId}`, { method: "DELETE" }), {
        params: Promise.resolve({ id: documentId }),
      }),
      retryDocument(new Request(`http://local/api/documents/${documentId}/retry`, { method: "POST" }), {
        params: Promise.resolve({ id: documentId }),
      }),
      listChats(new Request("http://local/api/chats")),
      getChat(new Request("http://local/api/chats/chat-1"), { params: Promise.resolve({ id: "chat-1" }) }),
      postChat(new Request("http://local/api/chat", { method: "POST", body: "{}" })),
      getUsage(new Request("http://local/api/usage")),
      listProviders(new Request("http://local/api/providers")),
      testProvider(new Request("http://local/api/providers/test", { method: "POST", body: "{}" })),
      getSettings(new Request("http://local/api/settings/providers")),
    ]);
    expect(responses.map((response) => response.status)).toEqual(Array(responses.length).fill(401));
  });
});
