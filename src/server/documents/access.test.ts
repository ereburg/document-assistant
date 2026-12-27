import { describe, expect, it } from "bun:test";
import { documentMutationDecision } from "./access";

const owner = "user-owner";
const stranger = "user-stranger";

describe("documentMutationDecision", () => {
  it("rejects the shared demo corpus before any change", () => {
    const decision = documentMutationDecision(
      { userId: owner, isDemoCorpus: true, status: "failed" },
      owner,
      "retry",
    );
    expect(decision).toMatchObject({ ok: false, status: 403, code: "demo_readonly" });
    expect(documentMutationDecision({ userId: owner, isDemoCorpus: true }, owner, "delete")).toMatchObject({
      ok: false,
      status: 403,
    });
  });

  it("allows retry only for the owner's failed document", () => {
    expect(documentMutationDecision({ userId: owner, status: failedStatus() }, owner, "retry")).toEqual({
      ok: true,
    });
    expect(documentMutationDecision({ userId: owner, status: "queued" }, owner, "retry")).toEqual({
      ok: true,
    });
    expect(documentMutationDecision({ userId: owner, status: "ready" }, owner, "retry")).toMatchObject({
      ok: false,
      status: 404,
    });
    expect(documentMutationDecision({ userId: stranger, status: "failed" }, owner, "retry")).toMatchObject({
      ok: false,
      status: 404,
    });
  });

  it("hides another user's document behind not found", () => {
    expect(documentMutationDecision({ userId: stranger }, owner, "delete")).toMatchObject({
      ok: false,
      status: 404,
      code: "not_found",
    });
  });
});

function failedStatus() {
  return "failed";
}
