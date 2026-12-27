import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "bun:test";
import { detectDocumentKind } from "./detect";
import { demoDocuments } from "./demo-sources";
import { assertZipUncompressedSize, docxToText } from "./docx-text";
import { parseDocument } from "./parse";
import { textDocx, textPdf } from "./text-document";

describe("demo documents", () => {
  it("keeps the five clinic titles and readable markdown", () => {
    expect(demoDocuments.map((document) => document.name)).toEqual([
      "pamyatka-severnaya.docx",
      "podgotovka-k-issledovaniyam.md",
      "pravila-kliniki-severnaya.md",
      "tarify-kliniki-severnaya.md",
      "tarify-severnaya.pdf",
    ]);
    expect(readdirSync("eval/docs").filter((name) => /\.(pdf|docx)$/i.test(name))).toEqual([]);
    for (const document of demoDocuments) {
      if (document.kind !== "md") continue;
      expect(readFileSync(`eval/docs/${document.name}`, "utf8")).toBe(document.text);
    }
  });

  it("builds a pdf and a docx whose text matches the readable source", async () => {
    const pdf = demoDocuments.find((document) => document.kind === "pdf");
    const docx = demoDocuments.find((document) => document.kind === "docx");
    if (!pdf || !docx) throw new Error("missing generated clinic documents");
    const pdfBytes = textPdf(pdf.text);
    const docxBytes = textDocx(docx.text);
    expect(detectDocumentKind(pdfBytes, pdf.name)?.kind).toBe("pdf");
    expect(detectDocumentKind(docxBytes, docx.name)?.kind).toBe("docx");
    expect(assertZipUncompressedSize(docxBytes)).toBeLessThan(20_000);
    const pdfText = (await parseDocument(pdfBytes, "pdf")).map((page) => page.text).join("\n");
    expect(pdfText).toContain("код прайса СЕВ-41");
    expect(pdfText).toContain("2 400 ₽");
    expect(await docxToText(docxBytes)).toContain("Памятка DOCX: возьмите паспорт и полис ОМС");
  });
});
