import { describe, expect, it } from "vitest";
import { announcedBody } from "./body-limit";

describe("announcedBody", () => {
  it("rejects a missing or oversized length before the file is read", () => {
    expect(announcedBody(null, 100)).toBe("missing");
    expect(announcedBody("1000000", 100)).toBe("too_large");
    expect(announcedBody("80", 100)).toBe("ok");
  });
});
