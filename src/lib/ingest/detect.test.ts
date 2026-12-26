import { expect, it } from "bun:test";
import { detectDocumentKind } from "./detect";

it("accepts UTF-8 crossing the sample boundary but rejects incomplete files", () => {
  for (const prefix of ["# ", "#  "]) {
    expect(detectDocumentKind(Buffer.from(prefix + "а".repeat(5000)), "текст.md")?.kind).toBe("md");
  }
  expect(detectDocumentKind(Buffer.from([0xd0]), "bad.md")).toBeNull();
});
