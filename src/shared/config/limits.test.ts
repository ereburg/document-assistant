import { describe, expect, it } from "bun:test";
import { MAX_SESSION_DOCUMENTS, MAX_USER_DOCUMENTS, sessionDocumentRoom } from "./limits";

describe("document limits", () => {
  it("keeps the daily address quota and adds a session ceiling", () => {
    expect(MAX_USER_DOCUMENTS).toBe(8);
    expect(MAX_SESSION_DOCUMENTS).toBeGreaterThan(MAX_USER_DOCUMENTS);
    expect(sessionDocumentRoom(MAX_SESSION_DOCUMENTS - 1).ok).toBe(true);
    const full = sessionDocumentRoom(MAX_SESSION_DOCUMENTS);
    expect(full.ok).toBe(false);
    if (!full.ok) expect(full.message).toContain(String(MAX_SESSION_DOCUMENTS));
  });
});
