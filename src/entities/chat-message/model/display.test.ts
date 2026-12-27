import { expect, it } from "bun:test";
import { fileInfo, formatSize, money, percent } from "./display";

it("only shows page count for PDFs, including older uploads", () => {
  expect(fileInfo("application/pdf", 3)).toBe("PDF · 3 стр.");
  expect(fileInfo("text/markdown", 1)).toBe("Markdown");
  expect(fileInfo("application/vnd.openxmlformats-officedocument.wordprocessingml.document", 1)).toBe("DOCX");
  expect(formatSize(10485760)).toBe("10 МБ");
});

it("keeps zero at zero and represents fractional charges", () => {
  expect(percent(0, 0)).toBe(0);
  expect(percent(0, 10)).toBe(0);
  expect(percent(16, 40)).toBe(40);
  expect(percent(100, 50)).toBe(100);
  expect(money(0.0001)).toContain("0,0001");
});
