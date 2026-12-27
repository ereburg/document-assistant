import { describe, expect, it } from "bun:test";
import { leadBodyIsSigned, signLeadBody } from "./lead-signature";

describe("leadBodyIsSigned", () => {
  it("accepts only a body signed by this server", () => {
    const body = JSON.stringify({ name: "Анна", contact: "a@b.c", summary: "запись" });
    expect(leadBodyIsSigned(body, signLeadBody(body))).toBe(true);
    expect(leadBodyIsSigned(body, null)).toBe(false);
    expect(leadBodyIsSigned(body, "00")).toBe(false);
  });
});
