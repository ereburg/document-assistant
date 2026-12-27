import { expect, it } from "bun:test";
import { fileInfo, formatSize } from "./display";

it("only shows page count for PDFs, including older uploads", () => {
  expect(fileInfo("application/pdf", 3)).toBe("PDF · 3 стр.");
  expect(fileInfo("text/markdown", 1)).toBe("Markdown");
  expect(fileInfo("application/vnd.openxmlformats-officedocument.wordprocessingml.document", 1)).toBe("DOCX");
  expect(formatSize(10485760)).toBe("10 МБ");
});
