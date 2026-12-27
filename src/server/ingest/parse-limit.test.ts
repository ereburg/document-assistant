import { describe, expect, it } from "bun:test";
import { assertExtractedSize } from "./parse";

describe("assertExtractedSize", () => {
  it("stops a document with too many pages or too much text", () => {
    expect(() => assertExtractedSize(41, 10)).toThrow(/страниц/);
    expect(() => assertExtractedSize(1, 400_001)).toThrow(/текста/);
    expect(() => assertExtractedSize(40, 1000)).not.toThrow();
  });
});
