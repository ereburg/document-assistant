import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "bun:test";
import { detectDocumentKind } from "./detect";
import { demoDocuments } from "./demo-sources";
import { assertZipUncompressedSize, docxToText } from "./docx-text";
import { parseDocument } from "./parse";
import { textDocx, textPdf } from "./text-document";

describe("demo documents", () => {
  it("keeps the six clinic titles and readable markdown", () => {
    expect(demoDocuments.map((document) => document.name)).toEqual([
      "pamyatka-severnaya.docx",
      "podgotovka-k-issledovaniyam.md",
      "pravila-kliniki-severnaya.md",
      "tarify-kliniki-severnaya.md",
      "tarify-severnaya.pdf",
      "Памятка пациента.pdf",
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

it("pairs the unique scan fact with its actual OCR coordinates and rejects mismatched bytes", async () => {
  const { readDemoScan } = await import("./demo-scan");
  const bytes = readFileSync("eval/demo/results.pdf");
  let recognized = false;
  const pages = await readDemoScan(bytes, async (page, _, layer) => {
    recognized = page === 2 && !!layer?.words.some(([word]) => word === "214");
    expect(layer?.words.find(([word]) => word === "214")).toEqual(["214", 1277, 1524, 91, 42]);
    expect(layer?.words.slice(-3).map(([word]) => word)).toEqual(["Клиника", "«Северная»", "2/2"]);
  });
  expect(recognized).toBe(true);
  expect(pages[1].text).toContain("Результаты анализов выдают в кабинете 214 на втором этаже.");
  expect(demoDocuments.some((doc) => doc.text.includes("214"))).toBe(false);
  await expect(readDemoScan(bytes.subarray(5))).rejects.toThrow("differ");
});
