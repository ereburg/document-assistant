import { describe, expect, it } from "bun:test";
import { announcedBody } from "./body-limit";

describe("announcedBody", () => {
  it("treats a missing length as unknown and still rejects an oversized length", () => {
    expect(announcedBody(null, 100)).toBe("unknown");
    expect(announcedBody("1000000", 100)).toBe("too_large");
    expect(announcedBody("80", 100)).toBe("ok");
  });
});
