import { describe, expect, it } from "bun:test";
import { cleanText } from "./clean";

describe("cleanText", () => {
  it("collapses spaces and extra blank lines", () => {
    expect(cleanText("Приём   терапевта \r\n\r\n\r\nс  07:30")).toBe("Приём терапевта\n\nс 07:30");
  });

  it("drops standalone page numbers and running footers", () => {
    const raw = "Правила записи\n12\nСтраница 2 из 4\nОтмена бесплатна за 4 часа\npage 3 of 9";
    expect(cleanText(raw)).toBe("Правила записи\nОтмена бесплатна за 4 часа");
  });
});
