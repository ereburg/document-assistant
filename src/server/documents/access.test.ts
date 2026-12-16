import { describe, expect, it } from "vitest";
import { DEMO_SESSION_ID } from "@/server/db/constants";
import { documentMutationDecision } from "./access";

const owner = "11111111-1111-4111-8111-111111111111";

describe("documentMutationDecision", () => {
  it("rejects the shared demo corpus before any change", () => {
    const decision = documentMutationDecision({ sessionId: DEMO_SESSION_ID, status: "failed" }, owner, "retry");
    expect(decision).toMatchObject({ ok: false, status: 403, code: "demo_readonly" });
    expect(documentMutationDecision({ sessionId: DEMO_SESSION_ID }, owner, "delete")).toMatchObject({ ok: false, status: 403 });
  });

  it("allows retry only for the owner's failed document", () => {
    expect(documentMutationDecision({ sessionId: owner, status: "failed" }, owner, "retry")).toEqual({ ok: true });
    expect(documentMutationDecision({ sessionId: owner, status: "ready" }, owner, "retry")).toMatchObject({ ok: false, status: 404 });
    expect(documentMutationDecision({ sessionId: "22222222-2222-4222-8222-222222222222", status: "failed" }, owner, "retry")).toMatchObject({
      ok: false,
      status: 404,
    });
  });

  it("does not let the reserved demo caller delete or upload through a forged session", () => {
    expect(documentMutationDecision({ sessionId: owner, status: "failed" }, DEMO_SESSION_ID, "delete")).toMatchObject({ ok: false, status: 403 });
  });
});
